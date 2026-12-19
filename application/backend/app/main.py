import asyncio
from typing import Annotated, Any

import redis.asyncio as redis
from fastapi import Depends, FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.artifacts import router as artifact_router
from app.api.v1.chat import router as chat_router
from app.api.v1.models import router as models_router
from app.api.v1.usage import router as usage_router
from app.api.v1.keys import router as keys_router
from app.api.v1.session import router as session_router

from app.core.config import settings
from app.core.database import get_db
from app.core.redis import get_redis
from app.core.storage import get_s3_client

from prometheus_fastapi_instrumentator import Instrumentator

app = FastAPI(title="RouteMyModel", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-RMM-CSRF", "X-RMM-Connection"],
)
app.include_router(chat_router, prefix="/v1")
app.include_router(artifact_router, prefix="/v1")
app.include_router(models_router, prefix="/v1")
app.include_router(usage_router, prefix="/v1")
app.include_router(keys_router, prefix="/v1")
app.include_router(session_router, prefix="/v1")
Instrumentator().instrument(app).expose(
    app, endpoint="/metrics", include_in_schema=False
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready")
async def ready(
    db: Annotated[AsyncSession, Depends(get_db)],
    redis_client: Annotated[redis.Redis, Depends(get_redis)],
    s3_client: Annotated[Any, Depends(get_s3_client)],
) -> JSONResponse:
    checks: dict[str, str] = {}

    try:
        await db.execute(text("SELECT 1"))
        checks["postgres"] = "ok"
    except Exception:
        checks["postgres"] = "error"

    try:
        await redis_client.ping()
        checks["redis"] = "ok"
    except Exception:
        checks["redis"] = "error"

    try:
        await asyncio.to_thread(s3_client.list_buckets)
        checks["minio"] = "ok"
    except Exception:
        checks["minio"] = "error"

    all_ok = all(v == "ok" for v in checks.values())
    return JSONResponse(
        status_code=status.HTTP_200_OK
        if all_ok
        else status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"status": "ready" if all_ok else "not_ready", "checks": checks},
    )
