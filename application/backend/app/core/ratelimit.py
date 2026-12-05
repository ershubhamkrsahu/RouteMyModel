import redis.asyncio as redis
from fastapi import HTTPException, status

from app.core.auth import WorkspacePrincipal
from app.core.config import settings

async def enforce_workspace_rate_limit(
        principal: WorkspacePrincipal,
        redis_client: redis.Redis,
) -> None:
    """Enforce a fixed-window per-workspace request limit in Redis."""
    key = f"ratelimit:{principal.workspace_id}"
    count = await redis_client.incr(key)
    if count == 1:
        await redis_client.expire(key, settings.rate_limit_window_seconds)

    if count > settings.rate_limit_requests:
        ttl = await redis_client.ttl(key)
        retry_after = max(ttl, 1)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Workspace rate limit exceeded",
            headers={"Retry-After": str(retry_after)}
        )