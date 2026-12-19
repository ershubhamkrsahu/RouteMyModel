import hashlib
import io

import pytest

from app.workers.artifact_validator import promote_quarantined_artifact


class _FakeWorkerS3:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], dict] = {}

    def get_object(self, Bucket: str, Key: str) -> dict:
        item = self.objects[(Bucket, Key)]
        return {"Body": io.BytesIO(item["body"])}

    def put_object(self, Bucket: str, Key: str, Body: bytes, Metadata: dict[str, str]) -> None:
        self.objects[(Bucket, Key)] = {"body": Body, "metadata": Metadata}

    def copy_object(self, Bucket, Key, CopySource, Metadata, MetadataDirective):
        self.put_object(Bucket, Key, self.objects[(CopySource["Bucket"], CopySource["Key"])]["body"], Metadata)

    def delete_object(self, Bucket: str, Key: str) -> None:
        self.objects.pop((Bucket, Key), None)


def test_promote_quarantined_artifact_moves_to_validated() -> None:
    s3 = _FakeWorkerS3()
    payload = b"valid-gguf-weights"
    sha = hashlib.sha256(payload).hexdigest()
    q_key = "quarantine/ws-alpha/private-echo-v1/weights.gguf"
    s3.put_object("routemymodel-artifacts", q_key, payload, {"sha256": sha})

    v_key = promote_quarantined_artifact(s3, "routemymodel-artifacts", q_key, sha)

    assert v_key == "validated/ws-alpha/private-echo-v1/weights.gguf"
    assert ("routemymodel-artifacts", q_key) not in s3.objects
    assert s3.objects[("routemymodel-artifacts", v_key)]["body"] == payload
    assert s3.objects[("routemymodel-artifacts", v_key)]["metadata"]["status"] == "validated"


def test_promote_rejects_checksum_mismatch() -> None:
    s3 = _FakeWorkerS3()
    payload = b"corrupted-weights"
    q_key = "quarantine/ws-alpha/private-echo-v1/bad.gguf"
    s3.put_object("routemymodel-artifacts", q_key, payload, {"sha256": "0" * 64})

    with pytest.raises(ValueError, match="Checksum mismatch"):
        promote_quarantined_artifact(s3, "routemymodel-artifacts", q_key, "0" * 64)

    assert ("routemymodel-artifacts", q_key) in s3.objects


def test_promote_rejects_non_quarantine_prefix() -> None:
    s3 = _FakeWorkerS3()
    with pytest.raises(ValueError, match="quarantine/"):
        promote_quarantined_artifact(s3, "routemymodel-artifacts", "validated/x.gguf", "abc")