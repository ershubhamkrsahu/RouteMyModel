import asyncio
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.seed import hash_api_key
from app.main import app
from app.models.tenant import ApiKey, Workspace


@pytest.fixture
def keys_client() -> TestClient: # pyright: ignore[reportInvalidTypeForm]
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
                ]
            )
            await session.commit()

    asyncio.run(init_db())

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with TestSessionLocal() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())


def test_create_list_use_and_revoke_api_key(keys_client: TestClient) -> None:
    created = keys_client.post(
        "/v1/keys",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert created.status_code == 201
    body = created.json()
    new_id = body["id"]
    new_key = body["api_key"]
    assert new_key.startswith("rmm_")

    # List returns metadata only (never api_key or key_hash)
    listed = keys_client.get(
        "/v1/keys",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert listed.status_code == 200
    assert all("api_key" not in item and "key_hash" not in item for item in listed.json())

    # New key authenticates successfully
    ok = keys_client.get("/v1/models", headers={"Authorization": f"Bearer {new_key}"})
    assert ok.status_code == 200

    # Cross-workspace revocation is forbidden
    forbidden = keys_client.delete(
        f"/v1/keys/{new_id}",
        headers={"Authorization": "Bearer rmm_ws_beta_key"},
    )
    assert forbidden.status_code == 403

    # Self-revocation is blocked
    self_revoke = keys_client.delete(
        "/v1/keys/key-alpha-1",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert self_revoke.status_code == 400

    # Owner revokes new key -> 204, then rejected with 401
    revoked = keys_client.delete(
        f"/v1/keys/{new_id}",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert revoked.status_code == 204

    rejected = keys_client.get("/v1/models", headers={"Authorization": f"Bearer {new_key}"})
    assert rejected.status_code == 401