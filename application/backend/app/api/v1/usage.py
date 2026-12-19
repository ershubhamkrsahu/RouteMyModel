from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import WorkspacePrincipal, require_workspace
from app.core.database import get_db
from app.models.usage import InferenceLog

router = APIRouter(tags=["usage"])


class UsageLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    workspace_id: str
    model_id: str
    provider: str
    stream: bool
    status_code: int
    latency_ms: int
    created_at: datetime


@router.get("/usage", response_model=list[UsageLogResponse])
async def list_usage(
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[InferenceLog]:
    result = await db.execute(
        select(InferenceLog)
        .where(InferenceLog.workspace_id == principal.workspace_id)
        .order_by(InferenceLog.created_at.desc())
        .limit(50)
    )

    return list(result.scalars().all())
