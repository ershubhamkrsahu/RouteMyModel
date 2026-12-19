from datetime import datetime
import uuid
from typing import Annotated, Literal, Any

from fastapi import APIRouter, Depends, HTTPException, status, Response
from fastapi.responses import JSONResponse
from app.core.storage import get_s3_client
from app.core.lifecycle import cleanup_model
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from app.core.auth import WorkspacePrincipal, require_workspace
from app.core.database import get_db
from app.models.tenant import RegisteredModel

router = APIRouter(tags=["models"])


class ModelCreateRequest(BaseModel):
    id: str = Field(
        min_length=1, max_length=128, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$"
    )
    provider: Literal["deterministic", "local_openai", "gguf"] = "deterministic"
    is_public: bool = False


class ModelUpdateRequest(BaseModel):
    provider: Literal["deterministic", "local_openai", "gguf"] | None = None
    is_public: bool | None = None


class ModelReponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_workspace_id: str
    is_public: bool
    provider: str
    status: str
    created_at: datetime
    cleanup_error: str | None = None


@router.post(
    "/models", response_model=ModelReponse, status_code=status.HTTP_201_CREATED
)
async def register_model(
    payload: ModelCreateRequest,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RegisteredModel:
    existing = await db.execute(
        select(RegisteredModel).where(RegisteredModel.id == payload.id)
    )
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Model '{payload.id}' already exists",
        )

    model = RegisteredModel(
        id=payload.id,
        owner_workspace_id=principal.workspace_id,
        is_public=payload.is_public,
        provider=payload.provider,
        generation=uuid.uuid4().hex,
    )

    db.add(model)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "Model identifier is already registered") from exc
    await db.refresh(model)

    return model


@router.get("/models", response_model=list[ModelReponse])
async def list_models(
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[RegisteredModel]:
    result = await db.execute(
        select(RegisteredModel)
        .where(
            or_(
                RegisteredModel.owner_workspace_id == principal.workspace_id,
                RegisteredModel.is_public.is_(True),
            )
        )
        .order_by(RegisteredModel.id.asc())
    )
    return list(result.scalars().all())


@router.delete("/models/{model_id}", status_code=204)
async def delete_model(
    model_id: str,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
    s3_client: Annotated[Any, Depends(get_s3_client)],
):
    model = await db.scalar(
        select(RegisteredModel).where(RegisteredModel.id == model_id).with_for_update()
    )
    if model is None:
        raise HTTPException(404, "Model not found")
    if model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(403, "Only the owning workspace can delete this model")
    model.status = "deleting"
    model.cleanup_error = None
    generation = model.generation
    # The model itself is the durable cleanup job and reserves the identifier until completion.
    await db.commit()
    complete = await cleanup_model(db, s3_client, model_id, generation)
    if complete:
        return Response(status_code=204)
    return JSONResponse(
        status_code=202,
        content={
            "id": model_id,
            "status": "cleanup_failed",
            "detail": "Model unavailable; file cleanup is pending. Retry deletion when storage is available.",
        },
    )


@router.patch("/models/{model_id}", response_model=ModelReponse)
async def update_model(
    model_id: str,
    payload: ModelUpdateRequest,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RegisteredModel:
    result = await db.execute(
        select(RegisteredModel).where(RegisteredModel.id == model_id).with_for_update()
    )
    model = result.scalar_one_or_none()
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' not found",
        )
    if model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owning workspace can update this model",
        )
    if model.status != "active":
        raise HTTPException(409, "Model cleanup is pending")
    if payload.provider is not None:
        model.provider = payload.provider
    if payload.is_public is not None:
        model.is_public = payload.is_public
    await db.commit()
    await db.refresh(model)
    return model
