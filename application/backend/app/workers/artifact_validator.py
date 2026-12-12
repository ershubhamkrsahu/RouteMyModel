import asyncio
import hashlib
import json
from typing import Any

from aiokafka import AIOKafkaConsumer

from app.core.config import settings
from app.core.storage import get_s3_client

def promote_quarantined_artifact(
        s3_client: Any,
        bucket: str,
        quarantine_key: str,
        expected_sha256: str,
) -> str:
    """Verify SHA-256 of a quarantined object and promote it to validated/."""
    if not quarantine_key.startswith("quarantine/"):
        raise ValueError(f"Expected quarantine/ key prefix, got: {quarantine_key}")

    obj = s3_client.get_object(Bucket=bucket, Key=quarantine_key)
    data: bytes = obj["Body"].read()
    actual_sha256 = hashlib.sha256(data).hexdigest()
    if actual_sha256 != expected_sha256:
        raise ValueError(f"Checksum mismatch for {quarantine_key}")

    validated_key = "validated/" + quarantine_key.removeprefix("quarantine/")
    s3_client.put_object(
        Bucket=bucket,
        Key=validated_key,
        Body=data,
        Metadata={"sha256": actual_sha256, "status": "validated"},
    )
    s3_client.delete_object(Bucket=bucket, Key=quarantine_key)
    return validated_key

async def run_worker() -> None:
    consumer = AIOKafkaConsumer(
        settings.kafka_artifact_topic,
        bootstrap_servers=settings.kafka_bootstrap_servers,
        group_id="artifact-validator",
        auto_offset_reset="latest",
    )
    s3_client = get_s3_client()
    await consumer.start()
    print(f"Artifact validator listening on {settings.kafka_artifact_topic}...")
    try:
        async for msg in consumer:
            event = json.loads(msg.value.decode("utf-8"))
            try:
                validated_key = await asyncio.to_thread(
                    promote_quarantined_artifact,
                    s3_client,
                    event["bucket"],
                    event["key"],
                    event["sha256"],
                )
                print(f"Promoted {event['key']} -> {validated_key}")
            except Exception as exc:
                print(f"Validation failed for {event.get('key')}: {exc}")
    finally:
        await consumer.stop()

if __name__ == "__main__":
    asyncio.run(run_worker())