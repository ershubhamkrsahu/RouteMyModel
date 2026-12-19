import asyncio
import threading
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from fastapi import HTTPException, status

from app.core.config import settings
from app.core.storage import get_s3_client


class GGUFLocalProvider:
    """In-process GGUF inference provider backed by MinIO validated/ artifacts and llama-cpp-python."""

    def __init__(
        self,
        cache_dir: str = "/tmp/rmm_gguf_cache",
        n_ctx: int = 2048,
        max_tokens: int = 256,
        storage_prefix: str = "validated/",
    ) -> None:
        self._storage_prefix = storage_prefix
        self._cache_dir = Path(cache_dir)
        self._n_ctx = n_ctx
        self._max_tokens = max_tokens
        self._lock = threading.Lock()
        self._models: dict[str, tuple[str, Any]] = {}

    def invalidate(self, model_id: str) -> None:
        import shutil

        with self._lock:
            cached = self._models.pop(model_id, None)
            if cached is not None:
                cached[1].close()
            path = self._cache_dir / model_id
            if path.parent == self._cache_dir:
                shutil.rmtree(path, ignore_errors=True)

    def _find_validated_gguf(self, model_id: str) -> tuple[str, str]:
        s3 = get_s3_client()
        objects = (
            obj
            for page in s3.get_paginator("list_objects_v2").paginate(
                Bucket=settings.s3_bucket, Prefix=self._storage_prefix
            )
            for obj in page.get("Contents", [])
        )
        for obj in objects:
            key: str = obj["Key"]
            parts = key.split("/")
            # Expected key shape: validated/{workspace_id}/{model_id}/{filename}
            if (
                len(parts) >= 4
                and parts[2] == model_id
                and key.lower().endswith(".gguf")
            ):
                etag = str(obj.get("ETag", ""))
                return key, etag
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No validated .gguf artifact found for model '{model_id}'. Upload a .gguf file and wait for validation.",
        )

    def _get_llama(self, model_id: str) -> Any:
        try:
            from llama_cpp import Llama
        except ImportError as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="llama-cpp-python is not installed in this backend environment",
            ) from exc

        key, etag = self._find_validated_gguf(model_id)
        with self._lock:
            cached = self._models.get(model_id)
            if cached is not None and cached[0] == f"{key}:{etag}":
                return cached[1]

            import hashlib

            cache_name = hashlib.sha256(f"{key}:{etag}".encode()).hexdigest() + ".gguf"
            local_path = self._cache_dir / model_id / cache_name
            local_path.parent.mkdir(parents=True, exist_ok=True)
            if not local_path.exists():
                s3 = get_s3_client()
                s3.download_file(settings.s3_bucket, key, str(local_path))

            if cached is not None:
                cached[1].close()
            llm = Llama(
                model_path=str(local_path),
                n_ctx=self._n_ctx,
                verbose=False,
            )
            self._models[model_id] = (f"{key}:{etag}", llm)
            return llm

    def _generate_sync(self, model_id: str, prompt: str) -> str:
        llm = self._get_llama(model_id)
        with self._lock:
            result = llm.create_chat_completion(
                messages=[{"role": "user", "content": prompt}],
                max_tokens=self._max_tokens,
                stream=False,
            )
        return str(result["choices"][0]["message"]["content"] or "")

    async def generate(self, model_id: str, prompt: str) -> str:
        return await asyncio.to_thread(self._generate_sync, model_id, prompt)

    async def stream_generate(self, model_id: str, prompt: str) -> AsyncIterator[str]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[str | Exception | None] = asyncio.Queue()

        def worker() -> None:
            try:
                llm = self._get_llama(model_id)
                with self._lock:
                    stream = llm.create_chat_completion(
                        messages=[{"role": "user", "content": prompt}],
                        max_tokens=self._max_tokens,
                        stream=True,
                    )
                    for chunk in stream:
                        delta = chunk["choices"][0]["delta"].get("content")
                        if delta:
                            loop.call_soon_threadsafe(queue.put_nowait, str(delta))
            except Exception as exc:
                loop.call_soon_threadsafe(queue.put_nowait, exc)
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, None)

        threading.Thread(target=worker, daemon=True).start()

        while True:
            item = await queue.get()
            if item is None:
                break
            if isinstance(item, Exception):
                raise item
            yield item
