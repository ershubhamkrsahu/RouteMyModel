import asyncio
import logging
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import WorkspacePrincipal, authorize_model_access, require_workspace
from app.core.config import settings
from app.core.database import get_db
from app.core.events import EventPublisher, get_event_publisher
from app.core.lifecycle import model_prefix, pages
from app.core.storage import get_s3_client, list_model_artifacts, upload_stream

router = APIRouter(tags=["artifacts"])
DB = Annotated[AsyncSession, Depends(get_db)]
Principal = Annotated[WorkspacePrincipal, Depends(require_workspace)]
S3 = Annotated[Any, Depends(get_s3_client)]


@router.post("/models/{model_id}/artifacts", status_code=201)
async def upload_model_artifact(
    model_id: str,
    principal: Principal,
    db: DB,
    s3_client: S3,
    publisher: Annotated[EventPublisher, Depends(get_event_publisher)],
    file: UploadFile = File(...),
):
    model = await authorize_model_access(model_id, principal, db, lock=True)
    if model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(403, "Only the owning workspace can upload artifacts")
    try:
        result = await asyncio.to_thread(
            upload_stream,
            s3_client,
            model.owner_workspace_id,
            model.id,
            file.filename or "",
            file.file,
            model.generation,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            503, "Upload failed. Storage is unavailable; retry when it recovers."
        ) from exc
    await db.commit()
    try:
        await publisher.publish(
            settings.kafka_artifact_topic,
            principal.workspace_id,
            {**result, "workspace_id": model.owner_workspace_id, "model_id": model.id},
        )
    except Exception:
        # Quarantine objects are also scanned by the worker, so a lost event is recoverable.
        logging.getLogger(__name__).warning(
            "Artifact notification failed; periodic validation will retry"
        )
    return result


@router.get("/models/{model_id}/artifacts")
async def get_model_artifacts(
    model_id: str, principal: Principal, db: DB, s3_client: S3
):
    model = await authorize_model_access(model_id, principal, db)
    try:
        return await asyncio.to_thread(
            list_model_artifacts,
            s3_client,
            model.owner_workspace_id,
            model.id,
            model.generation,
        )
    except Exception as exc:
        raise HTTPException(
            503, "Unable to retrieve artifacts. Storage is unavailable."
        ) from exc


class ArtifactDelete(BaseModel):
    key: str


@router.post("/models/{model_id}/artifacts/delete", status_code=204)
async def delete_artifact(
    model_id: str, payload: ArtifactDelete, principal: Principal, db: DB, s3_client: S3
):
    model = await authorize_model_access(model_id, principal, db, lock=True)
    if model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(403, "Only the owning workspace can delete artifacts")
    if not any(
        payload.key.startswith(model_prefix(model, stage))
        for stage in ("quarantine", "validated")
    ):
        raise HTTPException(403, "Artifact does not belong to this model")

    def remove():
        # Exact object keys only, including all versions; no client-directed prefix deletion.
        for page in pages(
            s3_client,
            "list_object_versions",
            Bucket=settings.s3_bucket,
            Prefix=payload.key,
        ):
            for obj in page.get("Versions", []) + page.get("DeleteMarkers", []):
                if obj["Key"] == payload.key:
                    s3_client.delete_object(
                        Bucket=settings.s3_bucket,
                        Key=payload.key,
                        VersionId=obj["VersionId"],
                    )
        if not s3_client.get_bucket_versioning(Bucket=settings.s3_bucket).get("Status"):
            s3_client.delete_object(Bucket=settings.s3_bucket, Key=payload.key)
        remaining = s3_client.list_object_versions(
            Bucket=settings.s3_bucket, Prefix=payload.key
        )
        if any(
            obj["Key"] == payload.key
            for obj in remaining.get("Versions", [])
            + remaining.get("DeleteMarkers", [])
        ):
            raise RuntimeError("Artifact versions remain")

    try:
        await asyncio.to_thread(remove)
        from app.api.v1.chat import _gguf_provider

        await asyncio.to_thread(_gguf_provider.invalidate, model_id)
    except Exception as exc:
        raise HTTPException(
            503, "Artifact cleanup failed; retry when storage is available"
        ) from exc
    await db.commit()
