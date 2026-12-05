import asyncio
import hashlib

from app.core.database import AsyncSessionLocal
from app.models.tenant import ApiKey, RegisteredModel, Workspace

def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

async def seed_dev_data() -> None:
    async with AsyncSessionLocal() as session:
        await session.merge(
            Workspace(
                id="ws-alpha", 
                name="Workspace Alpha"
                )
            )
        await session.merge(
            Workspace(
                id="ws-beta", 
                name="Workspace Beta"
                )
            )
        await session.flush()
        
        await session.merge(
            ApiKey(
                id="key-alpha-1",
                workspace_id="ws-alpha",
                key_hash=hash_api_key("rmm_ws_alpha_key"),
                is_active=True, 
                )
            )
        await session.merge(
            ApiKey(
                id="key-beta-1",
                workspace_id="ws-beta",
                key_hash=hash_api_key("rmm_ws_beta_key"),
                is_active=True
            )
        )
        await session.merge(
            RegisteredModel(
                id="private-echo-v1",
                owner_workspace_id="ws-alpha",
                is_public=False,
                provider="deterministic",
            )
        )
        await session.commit()

if __name__ == "__main__":
    asyncio.run(seed_dev_data())
    print("Seeded dev workspace, API keys, and registered models successfully.")