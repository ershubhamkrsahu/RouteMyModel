import json
from collections.abc import AsyncIterator

import httpx

class OpenAICompatibleProvider:
    """Adapter for local runtime (Ollama, llama.cpp server) or external OpenAI-compatible APIs."""

    def __init__(
            self,
            base_url: str,
            api_key: str = "local",
            timeout: float = 60.0,
            transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._timeout = timeout
        self._transport = transport

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self._api_key}"
        }

    async def generate(self, model_id: str,prompt : str) -> str:
        async with httpx.AsyncClient(
            timeout=self._timeout,
            trust_env=False,
            transport=self._transport
        ) as client:
            resp = await client.post(
                f"{self._base_url}/chat/completions",
                headers=self._headers(),
                json={
                    "model": model_id,
                    "messages": [{"role": "user", "content": prompt}],
                    "stream": False,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]

    async def stream_generate(self, model_id: str, prompt: str) -> AsyncIterator[str]:
        async with httpx.AsyncClient(
            timeout=self._timeout,
            trust_env=False,
            transport=self._transport
        ) as client:
            async with client.stream(
                "POST",
                f"{self._base_url}/chat/completions",
                headers=self._headers(),
                json={
                    "model": model_id,
                    "messages": [{"role": "user", "content": prompt}],
                    "stream": True,
                },
            ) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    payload = line.removeprefix("data: ").strip()
                    if payload == "[DONE]":
                        break
                    chunk = json.loads(payload)
                    content = chunk["choices"][0]["delta"].get("content")
                    if content:
                        yield content