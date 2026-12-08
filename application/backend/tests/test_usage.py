import asyncio
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.api.v1.chat import get_provider_resolver
from app.core.database import Base, get_db, get_session_factory
from app.core.redis import get_redis
from app.core.seed import hash_api_key
from app.main import app
from app.models.tenant import ApiKey, RegisteredModel, Workspace
from app.providers.deterministic import DeterministicProvider


class FakeRedis:
    def __init__(self) -> None:
        self._counts: dict[str, int] = {}

    async def incr(self, key: str) -> int:
        self._counts[key] = self._counts.get(key, 0) + 1
        return self._counts[key]

    async def expire(self, key: str, seconds: int) -> bool:
        return True

    async def ttl(self, key: str) -> int:
        return 60


@pytest.fixture
def usage_client() -> TestClient: # type: ignore
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestSessionLocal = async_sessionmaker(engine, expire_on_commit=False)

    async def init_db() -> None:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with TestSessionLocal() as session:
            session.add_all(
                [
                    Workspace(id="ws-alpha", name="Workspace Alpha"),
                    Workspace(id="ws-beta", name="Workspace Beta"),
                    ApiKey(
                        id="key-alpha-1",
                        workspace_id="ws-alpha",
                        key_hash=hash_api_key("rmm_ws_alpha_key"),
                        is_active=True,
                    ),
                    ApiKey(
                        id="key-beta-1",
                        workspace_id="ws-beta",
                        key_hash=hash_api_key("rmm_ws_beta_key"),
                        is_active=True,
                    ),
                    RegisteredModel(
                        id="private-echo-v1",
                        owner_workspace_id="ws-alpha",
                        is_public=False,
                        provider="deterministic",
                    ),
                ]
            )
            await session.commit()

    asyncio.run(init_db())

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with TestSessionLocal() as session:
            yield session

    fake_redis = FakeRedis()
    deterministic = DeterministicProvider()
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = lambda: fake_redis
    app.dependency_overrides[get_provider_resolver] = lambda: (lambda _name: deterministic)
    app.dependency_overrides[get_session_factory] = lambda: TestSessionLocal
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())


def test_usage_records_non_streaming_and_streaming_isolated_per_workspace(
    usage_client: TestClient,
) -> None:
    r1 = usage_client.post(
        "/v1/chat/completions",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"model": "private-echo-v1", "messages": [{"role": "user", "content": "one"}]},
    )
    assert r1.status_code == 200

    with usage_client.stream(
        "POST",
        "/v1/chat/completions",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={
            "model": "private-echo-v1",
            "messages": [{"role": "user", "content": "two"}],
            "stream": True,
        },
    ) as r2:
        assert r2.status_code == 200
        list(r2.iter_lines())

    alpha_logs = usage_client.get(
        "/v1/usage", headers={"Authorization": "Bearer rmm_ws_alpha_key"}
    ).json()
    beta_logs = usage_client.get(
        "/v1/usage", headers={"Authorization": "Bearer rmm_ws_beta_key"}
    ).json()

    assert len(alpha_logs) == 2
    assert {entry["stream"] for entry in alpha_logs} == {False, True}
    assert all(entry["workspace_id"] == "ws-alpha" and entry["status_code"] == 200 for entry in alpha_logs)
    assert beta_logs == []