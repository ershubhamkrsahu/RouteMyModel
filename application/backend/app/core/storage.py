import hashlib
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.core.config import settings

def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        region_name="us-east-1",
        config=Config(signature_version="s3v4"),
    )

def ensure_bucket_exists(client, bucket: str = settings.s3_bucket) -> None:
    try:
        client.head_bucket(Bucket=bucket)
    except ClientError:
        client.create_bucket(Bucket=bucket)

def upload_artifact(
        client,
        workspace_id: str,
        model_id: str,
        filename: str,
        data: bytes,
) -> dict[str, str | int]:
    """Validate size, hash content and store under a workspace-isolated quarantine prefix."""
    if not data:
        raise ValueError("Artifacts payload cannot be empty")
    if len(data) > settings.max_artifact_bytes:
        raise ValueError(f"Artifacts exceeds max_artifact_bytes ({settings.max_artifact_bytes})")

    safe_name = Path(filename).name
    if not safe_name or safe_name in {".",".."}:
        raise ValueError("Invalid artifact filename")

    sha256_hex = hashlib.sha256(data).hexdigest()

    key = f"quarantine/{workspace_id}/{model_id}/{safe_name}"

    ensure_bucket_exists(client, settings.s3_bucket)
    client.put_object(
        Bucket=settings.s3_bucket,
        Key=key,
        Body=data,
        Metadata={"sha256": sha256_hex}
    )

    return {
        "bucket": settings.s3_bucket,
        "key": key,
        "sha256": sha256_hex,
        "size_bytes": len(data),
    }


def list_model_artifacts(
    client,
    workspace_id: str,
    model_id: str,
) -> list[dict[str, str | int]]:
    """List quarantined and validated artifacts for a model in MinIO/S3."""
    items: list[dict[str, str | int]] = []
    for stage in ("validated", "quarantine"):
        prefix = f"{stage}/{workspace_id}/{model_id}/"
        try:
            resp = client.list_objects_v2(Bucket=settings.s3_bucket, Prefix=prefix)
        except ClientError:
            continue
        for obj in resp.get("Contents", []):
            key = obj["Key"]
            items.append(
                {
                    "key": key,
                    "filename": Path(key).name,
                    "status": stage,
                    "size_bytes": int(obj["Size"]),
                    "last_modified": obj["LastModified"].isoformat()
                    if hasattr(obj["LastModified"], "isoformat")
                    else str(obj["LastModified"]),
                }
            )
    return items