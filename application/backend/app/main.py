from fastapi import FastAPI

from app.api.v1.artifacts import router as artifact_router
from app.api.v1.chat import router as chat_router
from app.api.v1.models import router as models_router 
from app.api.v1.usage import router as usage_router

app = FastAPI(title="RouteMyModel", version="1.0.0")
app.include_router(chat_router, prefix="/v1")
app.include_router(artifact_router, prefix="/v1")
app.include_router(models_router, prefix="/v1")
app.include_router(usage_router, prefix="/v1")

@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}