# Platform redesign work log

Branch: feat/platform-redesign-and-lifecycle. Baseline: af39e06.

## Baseline

- Backend: 21 passed, 0 failed (pytest); one pre-existing Starlette/httpx deprecation warning.
- Frontend: ESLint passed; Next production build and TypeScript passed.
- Existing automated browser tests: none. Backend lint/type checker: not configured.
- No unrelated working-tree changes at start.

## Audit

Next 16.5.1 / React 19 / Tailwind 4, Geist fonts, custom SVG icons. Five routes share a large client dashboard. CSS uses arbitrary colors and substring-based light-theme overrides. API keys and active credentials are stored in localStorage, and demo credentials are hardcoded. Authentication is API-key-based; there are no users, memberships, login passwords, or roles. Keys are SHA-256 verified in PostgreSQL. All keys have workspace-wide access.

FastAPI routes enforce model ownership and private/public discovery. IDs are globally unique (a compatibility constraint). Model DELETE currently deletes only the SQL record, leaving S3 files. Storage has workspace/model prefixes in quarantine and validated; no artifact SQL table, sharing, deduplication, or model versions. Upload and validation read entire files into memory. Redpanda events trigger validation without model lifecycle checks; exceptions are printed and jobs can be lost. GGUF runs inside the backend with process-local loaded models and /tmp cache; external OpenAI-compatible inference and deterministic inference also exist. Redis implements workspace rate limits. Usage records only the latest 50 requests via API; token totals are not recorded.

Compose runs PostgreSQL, MinIO, Redis, Redpanda, backend, worker, frontend and Caddy. Kubernetes manifests are development examples with missing production persistence. No production data or infrastructure will be reset. CI runs backend pytest and frontend build. Database schema managed by Alembic.
