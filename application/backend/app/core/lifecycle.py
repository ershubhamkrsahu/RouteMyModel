"""Model-row locks serialize storage mutations across API and worker processes."""

import asyncio
import re
from botocore.exceptions import ClientError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.tenant import RegisteredModel

SAFE_SEGMENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")


def model_prefix(model: RegisteredModel, stage: str) -> str:
    if not SAFE_SEGMENT.fullmatch(
        model.owner_workspace_id
    ) or not SAFE_SEGMENT.fullmatch(model.id):
        raise ValueError(
            "Legacy identifier requires explicit administrative storage review"
        )
    if stage not in ("quarantine", "validated"):
        raise ValueError("Invalid storage stage")
    suffix = f"{model.generation}/" if model.generation else ""
    return f"{stage}/{model.owner_workspace_id}/{model.id}/{suffix}"


def pages(client, operation: str, **kwargs):
    yield from client.get_paginator(operation).paginate(**kwargs)


def purge_prefix(client, prefix: str) -> None:
    """Delete exact enumerated versions, including markers; never bypass retention."""
    bucket = settings.s3_bucket
    try:
        # Some S3-compatible stores omit uploads when Prefix is supplied. Enumerate
        # the bucket and filter exact ownership boundaries locally instead.
        for page in pages(client, "list_multipart_uploads", Bucket=bucket):
            for upload in page.get("Uploads", []):
                if not upload["Key"].startswith(prefix):
                    continue
                client.abort_multipart_upload(
                    Bucket=bucket, Key=upload["Key"], UploadId=upload["UploadId"]
                )
        for page in pages(client, "list_object_versions", Bucket=bucket, Prefix=prefix):
            for obj in page.get("Versions", []) + page.get("DeleteMarkers", []):
                client.delete_object(
                    Bucket=bucket, Key=obj["Key"], VersionId=obj["VersionId"]
                )
        # Covers unversioned stores as well as objects appearing during enumeration.
        for page in pages(client, "list_objects_v2", Bucket=bucket, Prefix=prefix):
            for obj in page.get("Contents", []):
                client.delete_object(Bucket=bucket, Key=obj["Key"])
        for page in pages(client, "list_multipart_uploads", Bucket=bucket):
            if any(
                upload["Key"].startswith(prefix) for upload in page.get("Uploads", [])
            ):
                raise RuntimeError("Multipart upload cleanup is incomplete")
        remaining = client.list_objects_v2(Bucket=bucket, Prefix=prefix, MaxKeys=1)
        versions = client.list_object_versions(Bucket=bucket, Prefix=prefix, MaxKeys=1)
        if (
            remaining.get("Contents")
            or versions.get("Versions")
            or versions.get("DeleteMarkers")
        ):
            raise RuntimeError("Storage cleanup has not completed")
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") != "NoSuchBucket":
            raise


async def cleanup_model(
    db: AsyncSession, client, model_id: str, generation: str
) -> bool:
    model = await db.scalar(
        select(RegisteredModel).where(RegisteredModel.id == model_id).with_for_update()
    )
    if model is None or model.generation != generation:
        return True
    if model.status == "active":
        return False
    try:
        for stage in ("quarantine", "validated"):
            await asyncio.to_thread(purge_prefix, client, model_prefix(model, stage))
        from app.api.v1.chat import _gguf_provider

        await asyncio.to_thread(_gguf_provider.invalidate, model.id)
    except Exception:
        model.status = "cleanup_failed"
        model.cleanup_error = "Storage cleanup failed. Check storage availability and retention policies, then retry."
        model.cleanup_attempts += 1
        await db.commit()
        return False
    await db.delete(model)
    await db.commit()
    return True
