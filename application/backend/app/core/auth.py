from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.config import settings
from app.core.seed import hash_api_key
from app.models.tenant import ApiKey, BrowserConnection, RegisteredModel


@dataclass(frozen=True)
class WorkspacePrincipal:
    workspace_id: str
    key_id: str


def expired(value: datetime | None) -> bool:
    return value is not None and value.replace(tzinfo=timezone.utc) <= datetime.now(
        timezone.utc
    )


def check_browser_origin(request: Request) -> None:
    # Cookie authentication requires both a trusted origin and a non-simple header.
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        if (
            origin not in settings.cors_origins
            or request.headers.get("x-rmm-csrf") != "1"
        ):
            raise HTTPException(403, "Request origin is not allowed")


async def require_workspace(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
) -> WorkspacePrincipal:
    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        key = await db.scalar(
            select(ApiKey).where(ApiKey.key_hash == hash_api_key(token))
        )
    else:
        check_browser_origin(request)
        token = request.cookies.get("rmm_session", "")
        connection = (
            await db.scalar(
                select(BrowserConnection).where(
                    BrowserConnection.session_hash == hash_api_key(token),
                    BrowserConnection.id == request.headers.get("x-rmm-connection", ""),
                )
            )
            if token
            else None
        )
        key = (
            await db.get(ApiKey, connection.key_id)
            if connection and not expired(connection.expires_at)
            else None
        )
    if key is None or not key.is_active or expired(key.expires_at):
        raise HTTPException(
            401,
            "Invalid, expired or revoked workspace credential",
            headers={"WWW-Authenticate": "Bearer"},
        )
    key.last_used_at = datetime.now(timezone.utc)
    # Authentication metadata must not hold a write transaction through streamed responses.
    await db.commit()
    return WorkspacePrincipal(workspace_id=key.workspace_id, key_id=key.id)


async def authorize_model_access(
    model_id: str,
    principal: WorkspacePrincipal,
    db: AsyncSession,
    *,
    lock: bool = False,
) -> RegisteredModel:
    query = select(RegisteredModel).where(RegisteredModel.id == model_id)
    if lock:
        query = query.with_for_update()
    model = await db.scalar(query)
    if model is None:
        raise HTTPException(404, "Model not found")
    if not model.is_public and model.owner_workspace_id != principal.workspace_id:
        raise HTTPException(403, "Workspace does not have access to this private model")
    if model.status != "active":
        raise HTTPException(
            409, "Model is unavailable while artifact cleanup is pending"
        )
    return model
