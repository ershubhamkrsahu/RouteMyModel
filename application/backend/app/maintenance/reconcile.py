"""Conservative orphan inventory. Run offline with model writers stopped before --apply."""

import argparse
import asyncio
import json
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.storage import get_s3_client
from app.models.tenant import RegisteredModel


async def reconcile(apply=False, min_age_hours=24):
    client = get_s3_client()
    cutoff = datetime.now(timezone.utc) - timedelta(hours=min_age_hours)
    async with AsyncSessionLocal() as db:
        owners = set(
            (
                await db.execute(
                    select(RegisteredModel.owner_workspace_id, RegisteredModel.id)
                )
            ).all()
        )
        candidates = []
        for stage in ("quarantine", "validated"):
            for page in client.get_paginator("list_objects_v2").paginate(
                Bucket=settings.s3_bucket, Prefix=f"{stage}/"
            ):
                for obj in page.get("Contents", []):
                    parts = obj["Key"].split("/")
                    # Unknown shapes and every generation of a live model are retained.
                    if (
                        len(parts) < 4
                        or not all(parts[:4])
                        or (parts[1], parts[2]) in owners
                        or obj["LastModified"] > cutoff
                    ):
                        continue
                    candidates.append(obj)
        versioned = client.get_bucket_versioning(Bucket=settings.s3_bucket).get(
            "Status"
        )
        if apply and versioned:
            raise RuntimeError(
                "Versioned orphan cleanup requires an administrator's explicit version inventory; dry-run only"
            )
        for obj in candidates:
            print(
                json.dumps(
                    {
                        "key": obj["Key"],
                        "bytes": obj["Size"],
                        "action": "delete" if apply else "candidate",
                    }
                )
            )
            if apply:
                # Caller must stop writers; check authoritative ownership again immediately before deletion.
                parts = obj["Key"].split("/")
                exists = await db.scalar(
                    select(RegisteredModel.id).where(
                        RegisteredModel.owner_workspace_id == parts[1],
                        RegisteredModel.id == parts[2],
                    )
                )
                if exists is not None:
                    raise RuntimeError("Model ownership changed; cleanup stopped")
                client.delete_object(
                    Bucket=settings.s3_bucket, Key=obj["Key"], IfMatch=obj["ETag"]
                )
        print(
            json.dumps(
                {
                    "candidate_count": len(candidates),
                    "reclaimable_bytes": sum(obj["Size"] for obj in candidates),
                    "dry_run": not apply,
                }
            )
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument(
        "--writers-stopped",
        action="store_true",
        help="Acknowledge API and validation writers have been stopped",
    )
    parser.add_argument("--min-age-hours", type=int, default=24)
    args = parser.parse_args()
    if args.min_age_hours < 24:
        parser.error("Minimum age must be at least 24 hours")
    if args.apply and not args.writers_stopped:
        parser.error("--apply requires --writers-stopped")
    asyncio.run(reconcile(args.apply, args.min_age_hours))
