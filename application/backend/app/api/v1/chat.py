import json
import time 
import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.auth import WorkspacePrincipal, authorize_model_access, require_workspace
from app.providers.deterministic import DeterministicProvider, InferenceProvider

from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db

import redis.asyncio as redis
from app.core.ratelimit import enforce_workspace_rate_limit
from app.core.redis import get_redis

router = APIRouter(tags=["inference"])

class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str

class ChatCompletionRequest(BaseModel):
    model: str
    messages: list[ChatMessage] = Field(min_length=1)
    stream: bool = False

def get_provider() -> InferenceProvider:
    return DeterministicProvider()

def _extract_prompt(messages: list[ChatMessage]) -> str:
    for msg in reversed(messages):
        if msg.role == "user":
            return msg.content
    return messages[-1].content

@router.post("/chat/completions")
async def chat_completions(
    payload: ChatCompletionRequest,
    principal: Annotated[WorkspacePrincipal, Depends(require_workspace)],
    provider: Annotated[InferenceProvider, Depends(get_provider)],
    db: Annotated[AsyncSession, Depends(get_db)],
    redis_client: Annotated[redis.Redis, Depends(get_redis)],
):
    # Enforce private-model ownership and workspace rate limit BEFORE ant provider work runs.
    await authorize_model_access(payload.model, principal, db)
    await enforce_workspace_rate_limit(principal, redis_client)

    prompt = _extract_prompt(payload.messages)
    completion_id = f"chatcmpl-{uuid.uuid4().hex[:12]}"
    created = int(time.time())

    if not payload.stream:
        reply = await provider.generate(payload.model, prompt)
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
            delta = {"role": "assistant", "content": chunk} if idx == 0 else {"content": chunk}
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

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache"},
    )