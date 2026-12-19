import asyncio
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.storage import get_s3_client
from unittest.mock import MagicMock
from app.core.seed import hash_api_key
from app.main import app
from app.models.tenant import ApiKey, Workspace


@pytest.fixture
def models_client() -> TestClient: # pyright: ignore[reportInvalidTypeForm]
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
    storage = MagicMock()
    storage.get_paginator.return_value.paginate.return_value = [{}]
    storage.list_objects_v2.return_value = {}
    storage.list_object_versions.return_value = {}
    app.dependency_overrides[get_s3_client] = lambda: storage
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())


def test_register_model_and_list_isolation(models_client: TestClient) -> None:
    r1 = models_client.post(
        "/v1/models",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"id": "alpha-private", "provider": "deterministic", "is_public": False},
    )
    assert r1.status_code == 201
    assert r1.json()["owner_workspace_id"] == "ws-alpha"

    r2 = models_client.post(
        "/v1/models",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"id": "alpha-public", "provider": "local_openai", "is_public": True},
    )
    assert r2.status_code == 201

    alpha_ids = [
        m["id"]
        for m in models_client.get(
            "/v1/models", headers={"Authorization": "Bearer rmm_ws_alpha_key"}
        ).json()
    ]
    beta_ids = [
        m["id"]
        for m in models_client.get(
            "/v1/models", headers={"Authorization": "Bearer rmm_ws_beta_key"}
        ).json()
    ]

    assert alpha_ids == ["alpha-private", "alpha-public"]
    assert beta_ids == ["alpha-public"]


def test_duplicate_model_registration_returns_409(models_client: TestClient) -> None:
    first = models_client.post(
        "/v1/models",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"id": "taken-model", "provider": "deterministic", "is_public": False},
    )
    assert first.status_code == 201

    dup = models_client.post(
        "/v1/models",
        headers={"Authorization": "Bearer rmm_ws_beta_key"},
        json={"id": "taken-model", "provider": "deterministic", "is_public": False},
    )
    assert dup.status_code == 409

def test_delete_model_owner_only(models_client: TestClient) -> None:
    create = models_client.post(
        "/v1/models",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"id": "alpha-del-test", "provider": "local_openai", "is_public": True},
    )
    assert create.status_code == 201

    forbidden = models_client.delete(
        "/v1/models/alpha-del-test",
        headers={"Authorization": "Bearer rmm_ws_beta_key"},
    )
    assert forbidden.status_code == 403

    deleted = models_client.delete(
        "/v1/models/alpha-del-test",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert deleted.status_code == 204

    missing = models_client.delete(
        "/v1/models/alpha-del-test",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert missing.status_code == 404

    restored = models_client.post(
        "/v1/models",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        json={"id": "alpha-del-test", "provider": "local_openai", "is_public": True},
    )
    assert restored.status_code == 201
    assert restored.json()["provider"] == "local_openai"
    assert restored.json()["is_public"] is True
