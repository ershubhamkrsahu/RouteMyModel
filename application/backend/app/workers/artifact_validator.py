import asyncio
import hashlib
import json
import logging
from typing import Any

from aiokafka import AIOKafkaConsumer
from sqlalchemy import select

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.lifecycle import cleanup_model, model_prefix
from app.core.storage import get_s3_client
from app.models.tenant import RegisteredModel

log = logging.getLogger(__name__)


def promote_quarantined_artifact(
    s3_client: Any, bucket: str, quarantine_key: str, expected_sha256: str
) -> str:
    if not quarantine_key.startswith("quarantine/"):
        raise ValueError("Expected quarantine/ key prefix")
    obj = s3_client.get_object(Bucket=bucket, Key=quarantine_key)
    digest = hashlib.sha256()
    try:
        while chunk := obj["Body"].read(1024 * 1024):
            digest.update(chunk)
    finally:
        obj["Body"].close()
    if digest.hexdigest() != expected_sha256:
        raise ValueError("Checksum mismatch")
    validated_key = "validated/" + quarantine_key.removeprefix("quarantine/")
    s3_client.copy_object(
        Bucket=bucket,
        Key=validated_key,
        CopySource={"Bucket": bucket, "Key": quarantine_key},
        Metadata={"sha256": digest.hexdigest(), "status": "validated"},
        MetadataDirective="REPLACE",
    )
    s3_client.delete_object(Bucket=bucket, Key=quarantine_key)
    return validated_key


async def validate_model(model_id: str, generation: str, client) -> None:
    async with AsyncSessionLocal() as db:
        model = await db.scalar(
            select(RegisteredModel)
            .where(RegisteredModel.id == model_id)
            .with_for_update()
        )
        if model is None or model.generation != generation or model.status != "active":
            return
        prefix = model_prefix(model, "quarantine")

        def validate():
            for page in client.get_paginator("list_objects_v2").paginate(
                Bucket=settings.s3_bucket, Prefix=prefix
            ):
                for obj in page.get("Contents", []):
                    key = obj["Key"]
                    metadata = client.head_object(
                        Bucket=settings.s3_bucket, Key=key
                    ).get("Metadata", {})
                    checksum = metadata.get("sha256")
                    if not checksum:
                        continue
                    try:
                        promote_quarantined_artifact(
                            client, settings.s3_bucket, key, checksum
                        )
                    except ValueError:
                        log.error(
                            "Artifact checksum verification failed; quarantined object retained"
                        )

        await asyncio.to_thread(validate)
        await db.commit()


async def sweep(client) -> None:
    async with AsyncSessionLocal() as db:
        models = (
            await db.execute(
                select(
                    RegisteredModel.id,
                    RegisteredModel.generation,
                    RegisteredModel.status,
                )
            )
        ).all()
    for model_id, generation, status in models:
        try:
            if status != "active":
                async with AsyncSessionLocal() as db:
                    await cleanup_model(db, client, model_id, generation)
            else:
                await validate_model(model_id, generation, client)
        except Exception:
            log.exception(
                "Lifecycle sweep failed; durable state retained for next retry"
            )


async def run_worker() -> None:
    client = get_s3_client()

    async def recovery():
        while True:
            try:
                await sweep(client)
            except Exception:
                log.exception("Database unavailable; lifecycle sweep will retry")
            await asyncio.sleep(settings.cleanup_interval_seconds)

    recovery_task = asyncio.create_task(recovery())
    try:
        while True:
            consumer = AIOKafkaConsumer(
                settings.kafka_artifact_topic,
                bootstrap_servers=settings.kafka_bootstrap_servers,
                group_id="artifact-validator",
                auto_offset_reset="earliest",
                enable_auto_commit=False,
            )
            try:
                await consumer.start()
                async for msg in consumer:
                    event = json.loads(msg.value.decode())
                    # Generation check rejects events for previous registrations. Legacy events
                    # are handled by the authoritative periodic scan rather than trusted blindly.
                    if "generation" in event and "model_id" in event:
                        await validate_model(
                            event["model_id"], event["generation"], client
                        )
                    await consumer.commit()
            except Exception:
                log.exception(
                    "Event processing unavailable; periodic recovery remains active"
                )
                await asyncio.sleep(5)
            finally:
                await consumer.stop()
    finally:
        recovery_task.cancel()
        await asyncio.gather(recovery_task, return_exceptions=True)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run_worker())
