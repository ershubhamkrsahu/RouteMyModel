import secrets
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import WorkspacePrincipal, require_workspace
from app.core.database import get_db
from app.core.seed import hash_api_key
from app.models.tenant import ApiKey

router = APIRouter(tags=["keys"])

class KeyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    is_active: bool
    created_at: datetime

class KeyCreateResponse(KeyResponse):
    api_key: str

@router.post("/keys", response_model=KeyCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_api_key(
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> KeyCreateResponse:
    raw_key = f"rmm_{secrets.token_urlsafe(24)}"
    record = ApiKey(
        id=f"key-{uuid.uuid4().hex[:8]}",
        workspace_id=principal.workspace_id,
        key_hash=hash_api_key(raw_key),
        is_active=True,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return KeyCreateResponse(
        id=record.id,
        workspace_id=record.workspace_id,
        is_active=record.is_active,
        created_at=record.created_at,
        api_key=raw_key,
    )

@router.get("/keys", response_model=list[KeyResponse])
async def list_api_keys(
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ApiKey]:
    result = await db.execute(
        select(ApiKey)
        .where(ApiKey.workspace_id == principal.workspace_id)
        .order_by(ApiKey.created_at.desc())
    )
    return list(result.scalars().all())

@router.delete("/keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: str,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    if key_id == principal.key_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot revoke the API key authenticating this request"
        )

    result = await db.execute(select(ApiKey).where(ApiKey.id == key_id))
    record = result.scalar_one_or_none()

    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Key '{key_id}' not found"
        )

    if record.workspace_id != principal.workspace_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Workspace does not own this API key"
        )

    record.is_active = False
    await db.commit()