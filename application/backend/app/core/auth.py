from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.seed import hash_api_key
from app.models.tenant import ApiKey, RegisteredModel

@dataclass(frozen=True)
class WorkspacePrincipal:
    workspace_id: str
    key_id: str

async def require_workspace(
        db: Annotated[AsyncSession, Depends(get_db)],
        authorization: Annotated[str | None, Header()] = None,
    ) -> WorkspacePrincipal:
    """Validate Bearer API key against PostgreSQL and return the owning workspace principal."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = authorization.removeprefix("Bearer ").strip()
    token_hash = hash_api_key(token)
    
    result = await db.execute(
        select(ApiKey).where(
            ApiKey.key_hash == token_hash, 
            ApiKey.is_active.is_(True))
    )

    api_key = result.scalar_one_or_none()
    if api_key is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid workspace API key",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return WorkspacePrincipal(
        workspace_id=api_key.workspace_id,
        key_id=api_key.id
    )


async def authorize_model_access(
        model_id: str, 
        principal: WorkspacePrincipal,
        db: AsyncSession,
    ) -> RegisteredModel:
    """Enforce workspace ownership on private models before inference runs."""
    result = await db.execute(select(RegisteredModel).where(RegisteredModel.id == model_id))
    model = result.scalar_one_or_none()

    if model is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' not found",
        )

    if not model.is_public and model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Workspace does not have access to this private model",
        )

    return model