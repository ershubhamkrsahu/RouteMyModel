import asyncio
import json
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.api.v1.chat import get_provider_resolver
from app.core.database import Base, get_db, get_session_factory
from app.core.seed import hash_api_key
from app.models.tenant import ApiKey, RegisteredModel, Workspace
from app.main import app
from app.providers.deterministic import DeterministicProvider

from app.core.redis import get_redis

from fastapi import HTTPException

class SpyProvider:
    def __init__(self):
        self._inner = DeterministicProvider()
        self.calls = 0

    async def generate(self, model_id: str, prompt: str) -> str:
        self.calls += 1
        return await self._inner.generate(model_id, prompt)

    async def stream_generate(self, model_id: str, prompt: str) -> AsyncIterator[str]:
        self.calls += 1
        async for chunk in self._inner.stream_generate(model_id, prompt):
            yield chunk

class FakeRedis:
    def __init__(self) -> None:
        self._counts: dict[str, int] = {}
        self._ttls: dict[str, int] = {}

    async def incr(self, key: str) -> int:
        self._counts[key] = self._counts.get(key, 0) + 1
        return self._counts[key]

    async def expire(self, key: str, seconds: int) -> bool:
        self._ttls[key] = seconds
        return True

    async def ttl(self, key: str) -> int:
        return self._ttls.get(key, -1)

@pytest.fixture
def client_and_spy() -> tuple[TestClient, SpyProvider]: # pyright: ignore[reportInvalidTypeForm]
    
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestSessionLocal = async_sessionmaker(engine, expire_on_commit=False)

    async def init_test_db() -> None:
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
                    )
                ]
            )
            await session.commit()

    asyncio.run(init_test_db())

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with TestSessionLocal() as session:
            yield session
    
    spy = SpyProvider()
    fake_redis = FakeRedis()
    app.dependency_overrides[get_provider_resolver] = lambda: (lambda _name: spy)
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis] = lambda: fake_redis
    app.dependency_overrides[get_session_factory] = lambda: TestSessionLocal
    try:
        yield TestClient(app), spy
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())

def test_health_ok(client_and_spy: tuple[TestClient, SpyProvider]) -> None:
    client, _ = client_and_spy
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}

def test_chat_completions_non_streaming(client_and_spy: tuple[TestClient, SpyProvider]) -> None:
    client, spy = client_and_spy
    resp = client.post(
        "/v1/chat/completions",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"model": "private-echo-v1", "messages": [{"role": "user", "content": "hello world"}]},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["object"] == "chat.completion"
    assert body["choices"][0]["message"]["content"] == "[Deterministic:private-echo-v1] 'hello world'"
    assert spy.calls == 1

def test_chat_completions_sse_stream_reconstructs_reply(
        client_and_spy: tuple[TestClient, SpyProvider]
    ) -> None:
    client, spy = client_and_spy
    with client.stream(
        "POST",
        "/v1/chat/completions",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={
            "model": "private-echo-v1",
            "messages": [{"role": "user", "content": "hello world"}], 
            "stream": True
        },
    ) as resp:
        assert resp.status_code == 200
        data_lines = [
            line.removeprefix("data: ")
            for line in resp.iter_lines()
            if line.startswith("data: ")
        ]

    assert data_lines[-1] == "[DONE]"
    frames = [json.loads(line) for line in data_lines[:-1]]
    reconstructed = "".join(
        frame["choices"][0]["delta"].get("content", "") for frame in frames
    )
    assert reconstructed == "[Deterministic:private-echo-v1] 'hello world'"
    assert frames[-1]["choices"][0]["finish_reason"] == "stop"
    assert spy.calls == 1

def test_chat_completions_denies_other_workspace_before_provider_runs(
        client_and_spy: tuple[TestClient, SpyProvider]
    ) -> None:
    client, spy = client_and_spy
    resp = client.post(
        "/v1/chat/completions",
        headers={"Authorization": "Bearer rmm_ws_beta_key"},
        json={"model": "private-echo-v1", "messages": [{"role": "user", "content": "hello world"}]},
    )
    assert resp.status_code == 403
    assert spy.calls == 0

def test_chat_completions_rate_limit_returns_429(
        client_and_spy: tuple[TestClient, SpyProvider],
) -> None:
    client, spy = client_and_spy
    for _ in range(5):
        resp = client.post(
            "/v1/chat/completions",
            headers={"Authorization": "Bearer rmm_ws_alpha_key"},
            json={"model": "private-echo-v1", "messages": [{"role": "user", "content": "ping"}]},
        )
        assert resp.status_code == 200

    sixth = client.post(
        "/v1/chat/completions",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"model": "private-echo-v1", "messages": [{"role": "user", "content": "ping"}]},
    )
    assert sixth.status_code == 429
    assert "Retry-After" in sixth.headers
    assert spy.calls == 5

def test_unsupported_provider_raises_400() -> None:
    resolver = get_provider_resolver()
    with pytest.raises(HTTPException) as exc_info:
        resolver("unknown-provider")
    assert exc_info.value.status_code == 400