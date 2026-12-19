import redis.asyncio as redis

from app.core.config import settings

redis_client = redis.from_url(settings.redis_url, decode_responses=True)


def get_redis() -> redis.Redis:
    return redis_client


async def check_redis_connection() -> bool:
    return bool(await redis_client.ping())
