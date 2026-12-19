"""Real PostgreSQL + MinIO tests. Only run against the documented disposable fixtures."""

import asyncio
import hashlib
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import boto3
import pytest
from botocore.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.events import get_event_publisher
from app.core.lifecycle import cleanup_model, purge_prefix
from app.core.seed import hash_api_key
from app.core.storage import get_s3_client
from app.main import app
from app.models.tenant import ApiKey, RegisteredModel, Workspace
from app.workers import artifact_validator as worker

pytestmark = pytest.mark.skipif(
    os.environ.get("RMM_INTEGRATION") != "1",
    reason="Requires disposable PostgreSQL and MinIO fixtures",
)
A = {"Authorization": "Bearer test-alpha"}
B = {"Authorization": "Bearer test-beta"}


@pytest.fixture
def env(monkeypatch):
    # Never accept production endpoints through environment overrides.
    engine = create_async_engine(
        "postgresql+asyncpg://rmmtest:rmm-isolated-test-only@127.0.0.1:15432/rmmtest",
        poolclass=NullPool,
    )
    factory = async_sessionmaker(engine, expire_on_commit=False)
    client = boto3.client(
        "s3",
        endpoint_url="http://127.0.0.1:19100",
        aws_access_key_id="rmmtest",
        aws_secret_access_key="rmm-isolated-test-only",
        region_name="us-east-1",
        config=Config(signature_version="s3v4"),
    )
    bucket = "rmm-test-" + uuid.uuid4().hex
    client.create_bucket(Bucket=bucket)
    monkeypatch.setattr(settings, "s3_bucket", bucket)
    monkeypatch.setattr(worker, "AsyncSessionLocal", factory)
    monkeypatch.setattr(settings, "session_secure", False)

    async def init():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
        async with factory() as db:
            db.add_all(
                [
                    Workspace(id="ws-alpha", name="Alpha"),
                    Workspace(id="ws-beta", name="Beta"),
                ]
            )
            await db.flush()
            db.add_all(
                [
                    ApiKey(
                        id="alpha",
                        workspace_id="ws-alpha",
                        key_hash=hash_api_key("test-alpha"),
                        is_active=True,
                    ),
                    ApiKey(
                        id="beta",
                        workspace_id="ws-beta",
                        key_hash=hash_api_key("test-beta"),
                        is_active=True,
                    ),
                ]
            )
            await db.commit()

    asyncio.run(init())

    async def database():
        async with factory() as db:
            yield db

    class Publisher:
        async def publish(self, *args):
            pass

    app.dependency_overrides[get_db] = database
    app.dependency_overrides[get_s3_client] = lambda: client
    app.dependency_overrides[get_event_publisher] = Publisher
    try:
        yield TestClient(app), client, bucket, factory
    finally:
        app.dependency_overrides.clear()
        purge_prefix(client, "")
        client.delete_bucket(Bucket=bucket)
        asyncio.run(engine.dispose())


def register(api, name="model", public=False):
    result = api.post(
        "/v1/models",
        headers=A,
        json={"id": name, "provider": "gguf", "is_public": public},
    )
    assert result.status_code == 201, result.text
    return result.json()


def upload(api, name="model", filename="weights.gguf"):
    response = api.post(
        f"/v1/models/{name}/artifacts",
        headers=A,
        files={"file": (filename, b"test-model-bytes")},
    )
    assert response.status_code == 201, response.text
    return response.json()


def objects(s3, bucket):
    return [
        o["Key"]
        for p in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket)
        for o in p.get("Contents", [])
    ]


@pytest.mark.parametrize("count", [0, 1, 3])
def test_cascade_real_objects(env, count):
    api, s3, bucket, _ = env
    register(api)
    for n in range(count):
        upload(api, filename=f"{n}.gguf")
    assert len(objects(s3, bucket)) == count
    assert api.delete("/v1/models/model", headers=A).status_code == 204
    assert objects(s3, bucket) == []
    assert api.get("/v1/models", headers=A).json() == []
    assert api.delete("/v1/models/model", headers=A).status_code == 404


@pytest.mark.parametrize("public", [False, True])
def test_public_and_private_owner_boundary(env, public):
    api, s3, bucket, _ = env
    register(api, public=public)
    upload(api)
    assert api.delete("/v1/models/model", headers=B).status_code == 403
    assert len(objects(s3, bucket)) == 1


@pytest.mark.parametrize("versioned", [False, True])
def test_both_stages_and_versions_removed_unrelated_preserved(env, versioned):
    api, s3, bucket, _ = env
    register(api)
    if versioned:
        s3.put_bucket_versioning(
            Bucket=bucket, VersioningConfiguration={"Status": "Enabled"}
        )
    item = upload(api)
    key = item["key"]
    worker.promote_quarantined_artifact(s3, bucket, key, item["sha256"])
    s3.put_object(Bucket=bucket, Key=key, Body=b"second version")
    s3.put_object(
        Bucket=bucket, Key="validated/ws-beta/model/unrelated.gguf", Body=b"keep"
    )
    assert api.delete("/v1/models/model", headers=A).status_code == 204
    assert objects(s3, bucket) == ["validated/ws-beta/model/unrelated.gguf"]
    versions = s3.list_object_versions(Bucket=bucket)
    assert all(
        v["Key"] == "validated/ws-beta/model/unrelated.gguf"
        for v in versions.get("Versions", []) + versions.get("DeleteMarkers", [])
    )


def test_storage_failure_durable_retry(env, monkeypatch):
    api, s3, bucket, factory = env
    register(api)
    item = upload(api)
    original = s3.delete_object
    monkeypatch.setattr(
        s3,
        "delete_object",
        lambda **kwargs: (_ for _ in ()).throw(RuntimeError("offline")),
    )
    assert api.delete("/v1/models/model", headers=A).status_code == 202
    listed = api.get("/v1/models", headers=A).json()[0]
    assert listed["status"] == "cleanup_failed"
    assert item["key"] in objects(s3, bucket)
    assert (
        api.post(
            "/v1/models/model/artifacts", headers=A, files={"file": ("new.gguf", b"no")}
        ).status_code
        == 409
    )
    assert (
        api.post(
            "/v1/models", headers=A, json={"id": "model", "provider": "gguf"}
        ).status_code
        == 409
    )
    monkeypatch.setattr(s3, "delete_object", original)
    # A fresh worker sweep discovers the durable job after an imagined process restart.
    asyncio.run(worker.sweep(s3))
    assert api.get("/v1/models", headers=A).json() == []
    assert objects(s3, bucket) == []


def test_delayed_job_cannot_touch_reused_name(env):
    api, s3, bucket, factory = env
    register(api)
    old = upload(api)
    assert api.delete("/v1/models/model", headers=A).status_code == 204
    register(api)
    new = upload(api)
    assert old["generation"] != new["generation"]
    asyncio.run(worker.validate_model("model", old["generation"], s3))

    async def old_cleanup():
        async with factory() as db:
            assert await cleanup_model(db, s3, "model", old["generation"])

    asyncio.run(old_cleanup())
    assert objects(s3, bucket) == [new["key"]]


def test_validation_and_delete_serialized(env, monkeypatch):
    api, s3, bucket, _ = env
    register(api)
    item = upload(api)
    started = Event()
    release = Event()
    original = worker.promote_quarantined_artifact

    def delayed(*args):
        started.set()
        assert release.wait(10)
        return original(*args)

    monkeypatch.setattr(worker, "promote_quarantined_artifact", delayed)
    with ThreadPoolExecutor() as pool:
        validation = pool.submit(
            asyncio.run, worker.validate_model("model", item["generation"], s3)
        )
        assert started.wait(10)
        deletion = pool.submit(api.delete, "/v1/models/model", headers=A)
        assert not deletion.done()
        release.set()
        validation.result(timeout=15)
        assert deletion.result(timeout=15).status_code == 204
    assert objects(s3, bucket) == []


def test_upload_and_delete_serialized(env, monkeypatch):
    api, s3, bucket, _ = env
    register(api)
    started = Event()
    release = Event()
    original = s3.upload_fileobj

    def delayed(*args, **kwargs):
        started.set()
        assert release.wait(10)
        return original(*args, **kwargs)

    monkeypatch.setattr(s3, "upload_fileobj", delayed)
    with ThreadPoolExecutor() as pool:
        uploading = pool.submit(upload, api)
        assert started.wait(10)
        deletion = pool.submit(api.delete, "/v1/models/model", headers=A)
        assert not deletion.done()
        release.set()
        uploading.result(timeout=15)
        assert deletion.result(timeout=15).status_code == 204
    assert objects(s3, bucket) == []


def test_standalone_artifact_permissions_and_cleanup(env):
    api, s3, bucket, _ = env
    register(api, public=True)
    item = upload(api)
    other = upload(api, filename="other.gguf")
    path = "/v1/models/model/artifacts/delete"
    assert api.post(path, headers=B, json={"key": item["key"]}).status_code == 403
    assert (
        api.post(
            path, headers=A, json={"key": "validated/ws-beta/anything"}
        ).status_code
        == 403
    )
    assert api.post(path, headers=A, json={"key": item["key"]}).status_code == 204
    assert objects(s3, bucket) == [other["key"]]


def test_invalid_identifiers_rejected(env):
    api, *_ = env
    for name in ("../escape", "a/b", ".hidden", "a\\b"):
        assert api.post("/v1/models", headers=A, json={"id": name}).status_code == 422


def test_connection_no_plaintext_and_csrf_and_revocation(env):
    api, _, _, factory = env
    headers = {"Origin": "http://localhost:3000", "X-RMM-CSRF": "1"}
    assert (
        api.post("/v1/session", json={"name": "A", "api_key": "test-alpha"}).status_code
        == 403
    )
    assert (
        api.post(
            "/v1/session", headers=headers, json={"name": "A", "api_key": "wrong"}
        ).status_code
        == 401
    )
    response = api.post(
        "/v1/session", headers=headers, json={"name": "A", "api_key": "test-alpha"}
    )
    assert response.status_code == 201
    assert (
        "HttpOnly" in response.headers["set-cookie"]
        and "SameSite=strict" in response.headers["set-cookie"]
    )
    connection = response.json()["id"]
    browser = {**headers, "X-RMM-Connection": connection}
    assert api.get("/v1/workspace", headers=browser).json()["id"] == "ws-alpha"
    assert (
        api.post(
            "/v1/models", headers={"X-RMM-Connection": connection}, json={"id": "bad"}
        ).status_code
        == 403
    )
    assert "test-alpha" not in api.get("/v1/session").text

    async def revoke():
        async with factory() as db:
            key = await db.get(ApiKey, "alpha")
            key.is_active = False
            await db.commit()

    asyncio.run(revoke())
    assert api.get("/v1/models", headers=browser).status_code == 401


def test_key_expiration_rotation_and_safe_metadata(env):
    api, *_ = env
    created = api.post(
        "/v1/keys",
        headers=A,
        json={"name": "Production", "expires_at": "2099-01-01T00:00:00Z"},
    ).json()
    secret = created["api_key"]
    assert created["suffix"] == secret[-4:]
    assert secret not in api.get("/v1/keys", headers=A).text
    replacement = api.post(f"/v1/keys/{created['id']}/rotate", headers=A)
    assert replacement.status_code == 201
    assert (
        api.get("/v1/models", headers={"Authorization": f"Bearer {secret}"}).status_code
        == 200
    )
    assert (
        api.post(
            "/v1/keys", headers=A, json={"expires_at": "2000-01-01T00:00:00Z"}
        ).status_code
        == 400
    )
    assert api.post(f"/v1/keys/{created['id']}/rotate", headers=B).status_code == 403


def test_versioned_standalone_delete_leaves_no_marker(env):
    api, s3, bucket, _ = env
    register(api)
    s3.put_bucket_versioning(
        Bucket=bucket, VersioningConfiguration={"Status": "Enabled"}
    )
    item = upload(api)
    assert (
        api.post(
            "/v1/models/model/artifacts/delete", headers=A, json={"key": item["key"]}
        ).status_code
        == 204
    )
    versions = s3.list_object_versions(Bucket=bucket)
    assert not versions.get("Versions") and not versions.get("DeleteMarkers")


def test_expired_key_rejected_and_child_expiration_bounded(env):
    from datetime import datetime, timezone, timedelta

    api, _, _, factory = env

    async def expire():
        async with factory() as db:
            key = await db.get(ApiKey, "beta")
            key.expires_at = datetime.now(timezone.utc) - timedelta(days=1)
            await db.commit()

    asyncio.run(expire())
    assert api.get("/v1/models", headers=B).status_code == 401
    parent = api.post(
        "/v1/keys",
        headers=A,
        json={"name": "Bounded", "expires_at": "2090-01-01T00:00:00Z"},
    ).json()
    child = api.post(
        "/v1/keys",
        headers={"Authorization": f"Bearer {parent['api_key']}"},
        json={"name": "Unbounded"},
    )
    assert child.status_code == 403


def test_missing_objects_and_multipart_cleanup(env):
    api, s3, bucket, _ = env
    register(api)
    item = upload(api)
    s3.delete_object(Bucket=bucket, Key=item["key"])
    s3.create_multipart_upload(Bucket=bucket, Key=item["key"])
    assert api.delete("/v1/models/model", headers=A).status_code == 204
    assert not s3.list_multipart_uploads(Bucket=bucket).get("Uploads")


def test_reconciliation_dry_run_and_age_guard(env, capsys, monkeypatch):
    from app.maintenance import reconcile as module

    api, s3, bucket, factory = env
    monkeypatch.setattr(module, "AsyncSessionLocal", factory)
    monkeypatch.setattr(module, "get_s3_client", lambda: s3)
    s3.put_object(
        Bucket=bucket, Key="validated/ws-alpha/deleted/file.gguf", Body=b"recent orphan"
    )
    # Fresh objects are excluded, and dry-run cannot mutate anything.
    asyncio.run(module.reconcile())
    assert len(objects(s3, bucket)) == 1
    assert '"dry_run": true' in capsys.readouterr().out
