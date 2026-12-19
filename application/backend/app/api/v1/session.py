import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    WorkspacePrincipal,
    check_browser_origin,
    expired,
    require_workspace,
)
from app.core.config import settings
from app.core.database import get_db
from app.core.seed import hash_api_key
from app.models.tenant import ApiKey, BrowserConnection, Workspace

router = APIRouter(tags=["workspace connections"])
DB = Annotated[AsyncSession, Depends(get_db)]


class ConnectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    api_key: str = Field(min_length=1, max_length=256)


class RenameRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class BootstrapRequest(BaseModel):
    connection_name: str = Field(min_length=1, max_length=80)
    workspace_name: str = Field(min_length=1, max_length=128)


@router.post("/session", status_code=201)
async def connect(
    payload: ConnectRequest, request: Request, response: Response, db: DB
):
    check_browser_origin(request)
    key = await db.scalar(
        select(ApiKey).where(ApiKey.key_hash == hash_api_key(payload.api_key.strip()))
    )
    if not key or not key.is_active or expired(key.expires_at):
        raise HTTPException(401, "Invalid, expired or revoked key")
    token = request.cookies.get("rmm_session") or secrets.token_urlsafe(32)
    session_hash = hash_api_key(token)
    existing = await db.scalar(
        select(BrowserConnection).where(
            BrowserConnection.session_hash == session_hash,
            BrowserConnection.key_id == key.id,
        )
    )
    connection = existing or BrowserConnection(
        id=uuid.uuid4().hex, session_hash=session_hash, key_id=key.id
    )
    connection.name = payload.name.strip()
    connection.expires_at = datetime.now(timezone.utc) + timedelta(
        hours=settings.session_hours
    )
    db.add(connection)
    await db.commit()
    response.set_cookie(
        "rmm_session",
        token,
        httponly=True,
        secure=settings.session_secure,
        samesite="strict",
        max_age=settings.session_hours * 3600,
        path="/",
    )
    response.headers["Cache-Control"] = "no-store"
    return {"id": connection.id}


@router.get("/session")
async def connections(request: Request, response: Response, db: DB):
    response.headers["Cache-Control"] = "no-store"
    token = request.cookies.get("rmm_session", "")
    rows = (
        (
            await db.execute(
                select(BrowserConnection, ApiKey, Workspace)
                .join(ApiKey, BrowserConnection.key_id == ApiKey.id)
                .join(Workspace, Workspace.id == ApiKey.workspace_id)
                .where(BrowserConnection.session_hash == hash_api_key(token))
            )
        ).all()
        if token
        else []
    )
    return [
        {
            "id": c.id,
            "name": c.name,
            "workspace_id": w.id,
            "workspace_name": w.name,
            "key_id": k.id,
            "access": "Workspace administrator",
        }
        for c, k, w in rows
        if k.is_active and not expired(k.expires_at) and not expired(c.expires_at)
    ]


async def owned_connection(request: Request, db: AsyncSession, connection_id: str):
    check_browser_origin(request)
    item = await db.scalar(
        select(BrowserConnection).where(
            BrowserConnection.id == connection_id,
            BrowserConnection.session_hash
            == hash_api_key(request.cookies.get("rmm_session", "")),
        )
    )
    if item is None:
        raise HTTPException(404, "Connection not found")
    return item


@router.delete("/session/{connection_id}", status_code=204)
async def disconnect(connection_id: str, request: Request, db: DB):
    item = await owned_connection(request, db, connection_id)
    await db.delete(item)
    await db.commit()


@router.patch("/session/{connection_id}")
async def rename(connection_id: str, payload: RenameRequest, request: Request, db: DB):
    item = await owned_connection(request, db, connection_id)
    item.name = payload.name.strip()
    await db.commit()
    return {"id": item.id, "name": item.name}


@router.get("/workspace")
async def workspace(
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)], db: DB
):
    item = await db.get(Workspace, principal.workspace_id)
    return {
        "id": item.id,
        "name": item.name,
        "key_id": principal.key_id,
        "access": "Workspace administrator",
        "max_artifact_bytes": settings.max_artifact_bytes,
    }


@router.post("/session/bootstrap", status_code=201)
async def bootstrap(payload: BootstrapRequest, request: Request, response: Response, db: DB):
    check_browser_origin(request)
    has_keys = await db.scalar(select(ApiKey.id).limit(1))
    if has_keys and not settings.allow_bootstrap:
        raise HTTPException(403, "Workspace bootstrap is disabled. Connect with an existing API key.")
    workspace = Workspace(id=f"ws-{uuid.uuid4().hex[:12]}", name=payload.workspace_name.strip())
    raw = f"rmm_{secrets.token_urlsafe(24)}"
    key = ApiKey(
        id=f"key-{uuid.uuid4().hex}",
        workspace_id=workspace.id,
        key_hash=hash_api_key(raw),
        is_active=True,
        name="Initial workspace key",
        suffix=raw[-4:],
    )
    token = request.cookies.get("rmm_session") or secrets.token_urlsafe(32)
    connection = BrowserConnection(
        id=uuid.uuid4().hex,
        session_hash=hash_api_key(token),
        key_id=key.id,
        name=payload.connection_name.strip(),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=settings.session_hours),
    )
    db.add(workspace)
    await db.flush()
    db.add(key)
    await db.flush()
    db.add(connection)
    await db.commit()
    response.set_cookie(
        "rmm_session",
        token,
        httponly=True,
        secure=settings.session_secure,
        samesite="strict",
        max_age=settings.session_hours * 3600,
        path="/",
    )
    response.headers["Cache-Control"] = "no-store"
    return {"id": connection.id, "api_key": raw, "workspace_id": workspace.id}
