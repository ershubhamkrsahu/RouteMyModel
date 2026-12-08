from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.artifacts import router as artifact_router
from app.api.v1.chat import router as chat_router
from app.api.v1.models import router as models_router 
from app.api.v1.usage import router as usage_router
from app.core.config import settings

app = FastAPI(title="RouteMyModel", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(chat_router, prefix="/v1")
app.include_router(artifact_router, prefix="/v1")
app.include_router(models_router, prefix="/v1")
app.include_router(usage_router, prefix="/v1")

@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}