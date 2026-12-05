import json
from collections.abc import AsyncIterator

from fastapi.testclient import TestClient
import pytest
from app.api.v1.chat import get_provider
from app.main import app
from app.providers.deterministic import DeterministicProvider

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

@pytest.fixture
def client_and_spy() -> tuple[TestClient, SpyProvider]:
    spy = SpyProvider()
    app.dependency_overrides[get_provider] = lambda: spy
    try:
        yield TestClient(app), spy
    finally:
        app.dependency_overrides.clear()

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