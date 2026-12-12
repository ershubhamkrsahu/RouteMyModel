from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import WorkspacePrincipal, authorize_model_access, require_workspace
from app.core.database import get_db
from app.core.storage import get_s3_client, list_model_artifacts, upload_artifact
from app.models.tenant import RegisteredModel

from app.core.config import settings
from app.core.events import EventPublisher, get_event_publisher

router = APIRouter(tags=["artifacts"])

@router.post("/models/{model_id}/artifacts", status_code=status.HTTP_201_CREATED)
async def upload_model_artifact(
    model_id: str,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
    s3_client: Annotated[Any, Depends(get_s3_client)],
    publisher: Annotated[EventPublisher, Depends(get_event_publisher)],
    file: UploadFile = File(...),
) -> dict[str, str | int]:
    result = await db.execute(select(RegisteredModel).where(RegisteredModel.id == model_id))
    model = result.scalar_one_or_none()

    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' not found",
        )

    # Strict owner check (even if a model is public, only its owing workspace can upload.)
    if model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Only the owning workspace can upload artifacts for this model",
        )

    data = await file.read()

    try:
        res = upload_artifact(
            s3_client,
            workspace_id=principal.workspace_id,
            model_id=model_id,
            filename=file.filename or "",
            data=data,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc)
        ) from exc

    await publisher.publish(
        settings.kafka_artifact_topic,
        principal.workspace_id,
        {**res, "workspace_id": principal.workspace_id, "model_id": model_id}
    )
    return res


@router.get("/models/{model_id}/artifacts")
async def get_model_artifacts(
    model_id: str,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
    s3_client: Annotated[Any, Depends(get_s3_client)],
) -> list[dict[str, str | int]]:
    model = await authorize_model_access(model_id, principal, db)
    return list_model_artifacts(
        s3_client,
        workspace_id=model.owner_workspace_id,
        model_id=model.id,
    )