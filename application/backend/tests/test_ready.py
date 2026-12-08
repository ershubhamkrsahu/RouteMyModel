from fastapi.testclient import TestClient

from app.core.database import get_db
from app.core.redis import get_redis
from app.core.storage import get_s3_client
from app.main import app


class _OkDB:
    async def execute(self, _stmt):
        return 1


class _OkRedis:
    async def ping(self) -> bool:
        return True


class _FailRedis:
    async def ping(self) -> bool:
        raise ConnectionError("redis down")


class _OkS3:
    def list_buckets(self) -> dict:
        return {"Buckets": []}


def test_ready_returns_200_when_all_ok() -> None:
    app.dependency_overrides[get_db] = lambda: _OkDB()
    app.dependency_overrides[get_redis] = lambda: _OkRedis()
    app.dependency_overrides[get_s3_client] = lambda: _OkS3()
    try:
        resp = TestClient(app).get("/ready")
        assert resp.status_code == 200
        assert resp.json() == {
            "status": "ready",
            "checks": {"postgres": "ok", "redis": "ok", "minio": "ok"},
        }
    finally:
        app.dependency_overrides.clear()


def test_ready_returns_503_when_dependency_fails() -> None:
    app.dependency_overrides[get_db] = lambda: _OkDB()
    app.dependency_overrides[get_redis] = lambda: _FailRedis()
    app.dependency_overrides[get_s3_client] = lambda: _OkS3()
    try:
        resp = TestClient(app).get("/ready")
        assert resp.status_code == 503
        assert resp.json() == {
            "status": "not_ready",
            "checks": {"postgres": "ok", "redis": "error", "minio": "ok"},
        }
    finally:
        app.dependency_overrides.clear()