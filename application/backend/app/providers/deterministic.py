from collections.abc import AsyncIterator
from typing import Protocol


class InferenceProvider(Protocol):
    """Contract that all inference adapters (deterministic, llama.cpp, external APIs) implement."""

    async def generate(self, model_id: str, prompt: str) -> str: ...

    def stream_generate(self, model_id: str, prompt: str) -> AsyncIterator[str]: ...


class DeterministicProvider:
    """Predictable in-process provider for testing routing, auth, and SSE framing."""

    def _build_reply(self, model_id: str, prompt: str) -> str:
        cleaned = prompt.strip() or "empty"
        return f"[Deterministic:{model_id}] '{cleaned}'"

    async def generate(self, model_id: str, prompt: str) -> str:
        return self._build_reply(model_id, prompt)

    async def stream_generate(self, model_id: str, prompt: str) -> AsyncIterator[str]:
        reply = self._build_reply(model_id, prompt)
        words = reply.split()
        for idx, word in enumerate(words):
            chunk = word if idx == 0 else f" {word}"
            yield chunk
