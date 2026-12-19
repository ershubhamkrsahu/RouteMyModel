import hashlib
from pathlib import Path
from tempfile import TemporaryFile
from uuid import uuid4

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
        config=Config(signature_version="s3v4", connect_timeout=5, read_timeout=30),
    )


def ensure_bucket_exists(client, bucket: str = settings.s3_bucket) -> None:
    try:
        client.head_bucket(Bucket=bucket)
    except ClientError as exc:
        if exc.response["Error"]["Code"] not in ("404", "NoSuchBucket"):
            raise
        client.create_bucket(Bucket=bucket)


def upload_artifact(
    client,
    workspace_id: str,
    model_id: str,
    filename: str,
    data: bytes,
    generation: str = "",
):
    from io import BytesIO

    return upload_stream(
        client, workspace_id, model_id, filename, BytesIO(data), generation
    )


def upload_stream(client, workspace_id, model_id, filename, stream, generation=""):
    from app.core.lifecycle import SAFE_SEGMENT

    if not SAFE_SEGMENT.fullmatch(workspace_id) or not SAFE_SEGMENT.fullmatch(model_id):
        raise ValueError("Invalid workspace or model identifier")
    safe_name = Path(filename).name
    if not safe_name or safe_name in (".", "..") or "\\" in safe_name:
        raise ValueError("Invalid artifact filename")
    digest = hashlib.sha256()
    size = 0
    with TemporaryFile() as spool:
        while chunk := stream.read(1024 * 1024):
            size += len(chunk)
            if size > settings.max_artifact_bytes:
                raise ValueError(
                    f"Artifact exceeds {settings.max_artifact_bytes} bytes"
                )
            digest.update(chunk)
            spool.write(chunk)
        if size == 0:
            raise ValueError("Artifact cannot be empty")
        scope = f"{generation}/{uuid4().hex}/" if generation else ""
        key = f"quarantine/{workspace_id}/{model_id}/{scope}{safe_name}"
        ensure_bucket_exists(client)
        spool.seek(0)
        client.upload_fileobj(
            spool,
            settings.s3_bucket,
            key,
            ExtraArgs={"Metadata": {"sha256": digest.hexdigest()}},
        )
    return {
        "bucket": settings.s3_bucket,
        "key": key,
        "size_bytes": size,
        "sha256": digest.hexdigest(),
        "generation": generation,
    }


def list_model_artifacts(
    client, workspace_id: str, model_id: str, generation: str = ""
):
    items = []
    for stage in ("validated", "quarantine"):
        suffix = f"{generation}/" if generation else ""
        prefix = f"{stage}/{workspace_id}/{model_id}/{suffix}"
        try:
            for page in client.get_paginator("list_objects_v2").paginate(
                Bucket=settings.s3_bucket, Prefix=prefix
            ):
                for obj in page.get("Contents", []):
                    modified = obj.get("LastModified")
                    items.append(
                        {
                            "key": obj["Key"],
                            "filename": Path(obj["Key"]).name,
                            "status": stage,
                            "size_bytes": int(obj["Size"]),
                            "last_modified": modified.isoformat()
                            if hasattr(modified, "isoformat")
                            else str(modified),
                        }
                    )
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "NoSuchBucket":
                raise
    return items
