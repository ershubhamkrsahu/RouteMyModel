import asyncio
import json
import time
import uuid
from collections.abc import AsyncIterator, Callable
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.auth import WorkspacePrincipal, authorize_model_access, require_workspace
from app.providers.deterministic import DeterministicProvider, InferenceProvider

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from app.core.database import get_db, get_session_factory

import redis.asyncio as redis
from app.core.ratelimit import enforce_workspace_rate_limit
from app.core.redis import get_redis

from app.core.config import settings
from app.providers.gguf_local import GGUFLocalProvider
from app.providers.openai_compat import OpenAICompatibleProvider

from app.models.usage import InferenceLog


router = APIRouter(tags=["inference"])


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ChatCompletionRequest(BaseModel):
    model: str
    messages: list[ChatMessage] = Field(min_length=1)
    stream: bool = False


ProviderResolver = Callable[[str], InferenceProvider]

_gguf_provider = GGUFLocalProvider()


def get_provider_resolver() -> ProviderResolver:
    providers: dict[str, InferenceProvider] = {
        "deterministic": DeterministicProvider(),
        "local_openai": OpenAICompatibleProvider(base_url=settings.local_llm_base_url),
        "gguf": _gguf_provider,
    }

    def resolve(provider_name: str) -> InferenceProvider:
        provider = providers.get(provider_name)
        if provider is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported provider '{provider_name}'",
            )
        return provider

    return resolve


def _extract_prompt(messages: list[ChatMessage]) -> str:
    for msg in reversed(messages):
        if msg.role == "user":
            return msg.content
    return messages[-1].content


async def _record_usage(
    db: AsyncSession,
    workspace_id: str,
    model_id: str,
    provider: str,
    stream: bool,
    status_code: int,
    start_ns: int,
) -> None:
    latency_ms = max(0, (time.perf_counter_ns() - start_ns) // 1_000_000)

    db.add(
        InferenceLog(
            id=uuid.uuid4().hex,
            workspace_id=workspace_id,
            model_id=model_id,
            provider=provider,
            stream=stream,
            status_code=status_code,
            latency_ms=latency_ms,
        )
    )

    await db.commit()


@router.post("/chat/completions")
async def chat_completions(
    payload: ChatCompletionRequest,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    resolve_provider: Annotated[ProviderResolver, Depends(get_provider_resolver)],
    db: Annotated[AsyncSession, Depends(get_db)],
    redis_client: Annotated[redis.Redis, Depends(get_redis)],
    session_factory: Annotated[
        async_sessionmaker[AsyncSession], Depends(get_session_factory)
    ],
):
    # Enforce private-model ownership and workspace rate limit BEFORE ant provider work runs.
    model = await authorize_model_access(payload.model, principal, db, lock=True)
    await enforce_workspace_rate_limit(principal, redis_client)
    provider = resolve_provider(model.provider)
    if model.provider == "gguf":
        from app.core.lifecycle import model_prefix

        provider = GGUFLocalProvider(storage_prefix=model_prefix(model, "validated"))

    prompt = _extract_prompt(payload.messages)
    completion_id = f"chatcmpl-{uuid.uuid4().hex[:12]}"
    created = int(time.time())

    start_ns = time.perf_counter_ns()

    if not payload.stream:
        try:
            reply = await provider.generate(payload.model, prompt)
        finally:
            if isinstance(provider, GGUFLocalProvider):
                await asyncio.to_thread(provider.invalidate, model.id)

        await _record_usage(
            db, principal.workspace_id, model.id, model.provider, False, 200, start_ns
        )

        return {
            "id": completion_id,
            "object": "chat.completion",
            "created": created,
            "model": payload.model,
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": reply},
                    "finish_reason": "stop",
                }
            ],
        }

    async def event_stream() -> AsyncIterator[str]:
        idx = 0
        async for chunk in provider.stream_generate(payload.model, prompt):
            delta = (
                {"role": "assistant", "content": chunk}
                if idx == 0
                else {"content": chunk}
            )
            frame = {
                "id": completion_id,
                "object": "chat.completion.chunk",
                "created": created,
                "model": payload.model,
                "choices": [{"index": 0, "delta": delta, "finish_reason": None}],
            }
            yield f"data: {json.dumps(frame)}\n\n"
            idx += 1

        stop_frame = {
            "id": completion_id,
            "object": "chat.completion.chunk",
            "created": created,
            "model": payload.model,
            "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
        }
        yield f"data: {json.dumps(stop_frame)}\n\n"
        yield "data: [DONE]\n\n"

        async with session_factory() as stream_db:
            await _record_usage(
                stream_db,
                principal.workspace_id,
                model.id,
                model.provider,
                True,
                200,
                start_ns,
            )

    async def managed_stream():
        try:
            async for frame in event_stream():
                yield frame
        finally:
            if isinstance(provider, GGUFLocalProvider):
                await asyncio.to_thread(provider.invalidate, model.id)
            await db.rollback()

    return StreamingResponse(
        managed_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache"},
    )
