import secrets
import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import WorkspacePrincipal, require_workspace, expired
from app.core.database import get_db
from app.core.seed import hash_api_key
from app.models.tenant import ApiKey

router = APIRouter(tags=["keys"])
DB = Annotated[AsyncSession, Depends(get_db)]
Principal = Annotated[WorkspacePrincipal, Depends(require_workspace)]


class KeyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    workspace_id: str
    is_active: bool
    created_at: datetime
    name: str
    suffix: str
    last_used_at: datetime | None
    expires_at: datetime | None


class KeyCreateResponse(KeyResponse):
    api_key: str


class KeyRequest(BaseModel):
    name: str = Field(default="API key", min_length=1, max_length=80)
    expires_at: datetime | None = None


@router.post("/keys", response_model=KeyCreateResponse, status_code=201)
async def create_api_key(
    principal: Principal, db: DB, payload: KeyRequest | None = None
):
    payload = payload or KeyRequest()
    if payload.expires_at and expired(payload.expires_at):
        raise HTTPException(400, "Expiration must be in the future")
    parent = await db.get(ApiKey, principal.key_id)
    if parent.expires_at and (
        payload.expires_at is None
        or payload.expires_at.replace(tzinfo=timezone.utc)
        > parent.expires_at.replace(tzinfo=timezone.utc)
    ):
        raise HTTPException(403, "A new key cannot outlive the credential creating it")
    raw = f"rmm_{secrets.token_urlsafe(24)}"
    record = ApiKey(
        id=f"key-{uuid.uuid4().hex}",
        workspace_id=principal.workspace_id,
        key_hash=hash_api_key(raw),
        is_active=True,
        name=payload.name.strip(),
        suffix=raw[-4:],
        expires_at=payload.expires_at,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return KeyCreateResponse(
        **KeyResponse.model_validate(record).model_dump(), api_key=raw
    )


@router.get("/keys", response_model=list[KeyResponse])
async def list_api_keys(principal: Principal, db: DB):
    return list(
        (
            await db.scalars(
                select(ApiKey)
                .where(ApiKey.workspace_id == principal.workspace_id)
                .order_by(ApiKey.created_at.desc())
            )
        ).all()
    )


async def owned_key(key_id, principal, db):
    key = await db.get(ApiKey, key_id)
    if key is None:
        raise HTTPException(404, "Key not found")
    if key.workspace_id != principal.workspace_id:
        raise HTTPException(403, "Workspace does not own this API key")
    return key


@router.patch("/keys/{key_id}", response_model=KeyResponse)
async def rename_key(key_id: str, payload: KeyRequest, principal: Principal, db: DB):
    key = await owned_key(key_id, principal, db)
    key.name = payload.name.strip()
    await db.commit()
    return key


@router.post("/keys/{key_id}/rotate", response_model=KeyCreateResponse, status_code=201)
async def rotate_key(key_id: str, principal: Principal, db: DB):
    key = await owned_key(key_id, principal, db)
    if not key.is_active or expired(key.expires_at):
        raise HTTPException(409, "Only an active key can be rotated")
    # Old key remains valid until explicitly revoked after applications migrate.
    return await create_api_key(
        principal, db, KeyRequest(name=key.name, expires_at=key.expires_at)
    )


@router.delete("/keys/{key_id}", status_code=204)
async def revoke_api_key(key_id: str, principal: Principal, db: DB):
    key = await owned_key(key_id, principal, db)
    if key_id == principal.key_id:
        raise HTTPException(
            400, "Switch to another key before revoking the credential currently in use"
        )
    key.is_active = False
    await db.commit()
