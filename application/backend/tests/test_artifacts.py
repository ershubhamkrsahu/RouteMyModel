import asyncio
import hashlib
from collections.abc import AsyncIterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.core.seed import hash_api_key
from app.core.storage import get_s3_client
from app.main import app
from app.models.tenant import ApiKey, RegisteredModel, Workspace
from app.core.events import get_event_publisher

class FakeS3Client:
    def __init__(self) -> None:
        self.buckets: set[str] = set()
        self.objects: dict[tuple[str, str], dict] = {}
        self.published: list[dict] = []

    def get_paginator(self, operation):
        client = self
        class Paginator:
            def paginate(self, **kwargs):
                yield getattr(client, operation)(**kwargs)
        return Paginator()

    def upload_fileobj(self, stream, bucket, key, ExtraArgs):
        self.put_object(bucket, key, stream.read(), ExtraArgs["Metadata"])

    def head_bucket(self, Bucket: str) -> None:
        if Bucket not in self.buckets:
            from botocore.exceptions import ClientError

            raise ClientError({"Error": {"Code": "404", "Message": "Not Found"}}, "HeadBucket")

    def create_bucket(self, Bucket: str) -> None:
        self.buckets.add(Bucket)

    def put_object(self, Bucket: str, Key: str, Body: bytes, Metadata: dict[str, str]) -> None:
        self.objects[(Bucket, Key)] = {"body": Body, "metadata": Metadata}

    def list_objects_v2(self, Bucket: str, Prefix: str) -> dict:
        contents = [
            {
                "Key": key,
                "Size": len(val["body"]),
                "LastModified": "2026-12-12T10:00:00Z",
            }
            for (b, key), val in self.objects.items()
            if b == Bucket and key.startswith(Prefix)
        ]
        return {"Contents": contents}

class FakeEventPublisher:
    def __init__(self, sink: list[dict]) -> None:
        self._sink = sink

    async def publish(self, topic: str, key: str, payload: dict) -> None:
        self._sink.append({"topic": topic, "key": key, "payload": payload})

@pytest.fixture
def artifact_client() -> tuple[TestClient, FakeS3Client]: # type: ignore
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
                    RegisteredModel(
                        id="public-echo-v1",
                        owner_workspace_id="ws-alpha",
                        is_public=True,
                        provider="deterministic",
                    ),
                ]
            )
            await session.commit()

    asyncio.run(init_db())

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with TestSessionLocal() as session:
            yield session

    fake_s3 = FakeS3Client()
    fake_events = FakeEventPublisher(fake_s3.published)
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_s3_client] = lambda: fake_s3
    app.dependency_overrides[get_event_publisher] = lambda: fake_events
    try:
        yield TestClient(app), fake_s3
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())


def test_owner_uploads_artifact_to_quarantine(
    artifact_client: tuple[TestClient, FakeS3Client],
) -> None:
    client, s3 = artifact_client
    payload = b"dummy-gguf-bytes"
    resp = client.post(
        "/v1/models/private-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        files={"file": ("weights.gguf", payload, "application/octet-stream")},
    )
    assert resp.status_code == 201
    body = resp.json()
    expected_sha = hashlib.sha256(payload).hexdigest()
    assert body["key"] == "quarantine/ws-alpha/private-echo-v1/weights.gguf"
    assert body["sha256"] == expected_sha
    assert body["size_bytes"] == len(payload)
    assert s3.objects[(body["bucket"], body["key"])]["body"] == payload
    assert len(s3.published) == 1
    assert s3.published[0]["topic"] == "artifact.uploaded"
    assert s3.published[0]["payload"]["key"] == body["key"]

def test_other_workspace_cannot_upload_even_to_public_model(
    artifact_client: tuple[TestClient, FakeS3Client],
) -> None:
    client, s3 = artifact_client
    resp = client.post(
        "/v1/models/public-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_beta_key"},
        files={"file": ("evil.gguf", b"bad-weights", "application/octet-stream")},
    )
    assert resp.status_code == 403
    assert len(s3.objects) == 0
    assert len(s3.published) == 0


def test_empty_artifact_rejected_with_400(
    artifact_client: tuple[TestClient, FakeS3Client],
) -> None:
    client, s3 = artifact_client
    resp = client.post(
        "/v1/models/private-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        files={"file": ("empty.gguf", b"", "application/octet-stream")},
    )
    assert resp.status_code == 400
    assert len(s3.objects) == 0


def test_path_traversal_filename_is_sanitized(
    artifact_client: tuple[TestClient, FakeS3Client],
) -> None:
    client, _ = artifact_client
    resp = client.post(
        "/v1/models/private-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        files={"file": ("../../ws-beta/hack.gguf", b"ok", "application/octet-stream")},
    )
    assert resp.status_code == 201
    assert resp.json()["key"] == "quarantine/ws-alpha/private-echo-v1/hack.gguf"


def test_list_artifacts_respects_model_isolation(
    artifact_client: tuple[TestClient, FakeS3Client],
) -> None:
    client, _ = artifact_client
    upload = client.post(
        "/v1/models/private-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
        files={"file": ("model.gguf", b"gguf-bytes", "application/octet-stream")},
    )
    assert upload.status_code == 201

    owner_list = client.get(
        "/v1/models/private-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_alpha_key"},
    )
    assert owner_list.status_code == 200
    items = owner_list.json()
    assert len(items) == 1
    assert items[0]["filename"] == "model.gguf"
    assert items[0]["status"] == "quarantine"
    assert items[0]["size_bytes"] == 10

    other_list = client.get(
        "/v1/models/private-echo-v1/artifacts",
        headers={"Authorization": "Bearer rmm_ws_beta_key"},
    )
    assert other_list.status_code == 403