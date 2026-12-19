# Platform redesign operations

## Deployment and migration

Back up PostgreSQL and the artifact bucket first. Do not run `docker compose down -v`.
Stop the old API and worker before migration so old validation code cannot promote deleted objects.
Existing models keep their legacy storage paths; new registrations use immutable generation subdirectories.
No existing objects are automatically purged by migration.

From `application/docker`:

```sh
docker compose stop backend worker
docker compose build backend worker frontend
docker compose run --rm backend uv run --no-dev alembic upgrade head
docker compose up -d --wait backend worker frontend
```

Set `CORS_ORIGINS` in `.env` to a JSON array containing the exact browser origin, e.g.
`["https://models.example.com"]`. Keep `SESSION_SECURE=true` in production and use HTTPS.
The frontend uses same-origin `/v1` through Caddy in Compose. Local development must use
matching hostnames for frontend and API (`127.0.0.1` on both, or configure both as `localhost`).
Set `SESSION_SECURE=false` only for local HTTP. No production seed runs automatically.
The explicit development seed module still supplies the existing demo fixtures; do not run it in production.

Workers now require `DATABASE_URL`, with the same database as the API. Kubernetes deployments
must provide it in `routemymodel-secrets`. Existing Kubernetes manifests remain development examples:
production persistence, secrets, TLS and deployment orchestration need operator configuration.

## Connections and keys

No personal user identity or membership system is added. A connection authenticates an existing
workspace API key. The server stores a hash of the random session token and a reference to the key.
The browser gets an HttpOnly, SameSite=Strict cookie (Secure in production). Mutation requests
require a configured Origin and `X-RMM-CSRF: 1`. Every request rechecks key revocation and expiration.
Raw keys are removed from the old localStorage fields on first load; reconnect after upgrading.
Connection IDs are not credentials on their own. Disconnecting deletes the selected connection,
not the workspace or key. Session lifetime defaults to eight hours (`SESSION_HOURS`).

Existing bearer clients continue working. Every key retains workspace administrator access;
there are no cosmetic scopes. New keys can be named and expire; child credentials cannot outlive
the creating key. Rotation issues a replacement, leaving the old key valid until explicit revocation.
Full secrets are shown once and cleared when dismissed. Existing keys have no suffix until rotated.

## Model deletion and recovery

DELETE first takes a PostgreSQL model-row lock, verifies ownership and commits `deleting`.
The retained model row is the durable cleanup job and prevents name reuse until cleanup succeeds.
Uploads and validation lock the same row. Inference also locks it for the duration of the request.
Cleanup enumerates exact objects, all versions and delete markers within the trusted owner/model/generation
prefixes, and aborts multipart uploads there. Retention errors are not bypassed. A 204 means required
storage cleanup completed; 202 means the model is unavailable and cleanup needs retry.

The worker scans models every `CLEANUP_INTERVAL_SECONDS` (default 30), retries pending cleanup,
and scans active quarantine prefixes to recover missing events. Failures preserve the model row and
increment `cleanup_attempts`; retries continue until storage recovers. Operators can inspect
`status`, `cleanup_error`, `cleanup_attempts` in `registered_models`, or retry DELETE as the owner.
There is no fake Undo. Old generation jobs cannot delete or promote files for a re-registered model.
Shared-artifact references and model versions do not exist in this schema. Model IDs remain globally unique.

GGUF runtime instances are scoped to a request and closed after completion. Local downloaded files are
removed when the request completes. This conservative lifetime avoids stale models across backend replicas,
but costs model load latency on each GGUF request. Benchmark real GGUF workloads before production rollout.
Historical `/tmp/rmm_gguf_cache` files on old replicas may need maintenance after those processes stop.

Individual artifact deletion checks owner and exact model prefix, removes versions and updates the list.
Removing the last GGUF makes subsequent inference fail with an explicit missing-artifact response.
The UI labels only successfully checksum-promoted artifacts Verified; quarantine remains Validation pending.
Checksum failures are retained in quarantine and worker logs; no invented failure metadata is shown.

## Existing orphans

Dry-run inventory, from the backend container:

```sh
uv run --no-dev python -m app.maintenance.reconcile
```

Objects under live model identities are preserved, including all generations. Unknown paths and objects
under 24 hours old are excluded. Review the JSON inventory. For explicit cleanup, stop API and worker
writers, then use a one-off backend container:

```sh
docker compose stop backend worker
docker compose run --rm backend uv run --no-dev python -m app.maintenance.reconcile --apply --writers-stopped
docker compose up -d backend worker
```

This command is NOT run automatically. Versioned orphan cleanup is deliberately dry-run only; an operator
must review version and retention inventory. Never apply while uploads or workers are running.

## Verification

```sh
cd application/frontend
bun install --frozen-lockfile
bun run lint
bun run build
cd ../backend
uv sync --frozen
uv run pytest -q
```

Real integration tests use only disposable fixed localhost fixtures, never configured production endpoints:

```sh
docker run -d --name rmm-redesign-test-storage -p 127.0.0.1:19100:9000 -e MINIO_ROOT_USER=rmmtest -e MINIO_ROOT_PASSWORD=rmm-isolated-test-only cgr.dev/chainguard/minio:latest server /data
docker run -d --name rmm-redesign-test-postgres -p 127.0.0.1:15432:5432 -e POSTGRES_USER=rmmtest -e POSTGRES_PASSWORD=rmm-isolated-test-only -e POSTGRES_DB=rmmtest postgres:16-alpine
RMM_INTEGRATION=1 uv run pytest -q
```

The integration fixture recreates tables only in the disposable `rmmtest` database and uses unique
`rmm-test-*` buckets. Run serially. Browser verification is `application/frontend/verification/browser.mjs`;
set `PLAYWRIGHT_MODULE` to an installed Playwright module. It expects a seeded disposable backend at
127.0.0.1:8000 and frontend at 127.0.0.1:3000, SESSION_SECURE=false, plus a matching allowed origin.
Do not run it on production. Screenshots go to `/tmp/rmm-redesign-screenshots`.
