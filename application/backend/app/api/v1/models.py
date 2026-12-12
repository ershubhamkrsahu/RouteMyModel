from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import WorkspacePrincipal, require_workspace
from app.core.database import get_db
from app.models.tenant import RegisteredModel

router = APIRouter(tags=["models"])

class ModelCreateRequest(BaseModel):
    id: str = Field(min_length=1, max_length=128)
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

@router.post("/models", response_model=ModelReponse, status_code=status.HTTP_201_CREATED)
async def register_model(
    payload: ModelCreateRequest,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RegisteredModel:
    existing = await db.execute(select(RegisteredModel).where(RegisteredModel.id == payload.id))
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
    )

    db.add(model)
    await db.commit()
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
                RegisteredModel.is_public.is_(True)
            )
        )
        .order_by(RegisteredModel.id.asc())
    )
    return list(result.scalars().all())

@router.delete("/models/{model_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_model(
    model_id: str,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    result = await db.execute(select(RegisteredModel).where(RegisteredModel.id == model_id))
    model = result.scalar_one_or_none()
    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' not found",
        )

    if model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owning workspace can delete this model",
        )

    await db.delete(model)
    await db.commit()


@router.patch("/models/{model_id}", response_model=ModelReponse)
async def update_model(
    model_id: str,
    payload: ModelUpdateRequest,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RegisteredModel:
    result = await db.execute(select(RegisteredModel).where(RegisteredModel.id == model_id))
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
    if payload.provider is not None:
        model.provider = payload.provider
    if payload.is_public is not None:
        model.is_public = payload.is_public
    await db.commit()
    await db.refresh(model)
    return model