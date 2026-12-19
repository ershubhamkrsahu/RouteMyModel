# RouteMyModel architecture

Interactive diagram: [open `architecture.html`](architecture.html) in a browser. It has seven source-cited flows, a Local dev / Docker Compose deployment toggle, step playback, a click-through evidence panel, theme/fullscreen controls, keyboard navigation, and movable nodes.

## Scope and source

This is a code-grounded map of the repository at commit [`fc96bde`](https://github.com/ershubhamkrsahu/RouteMyModel/commit/fc96bde). Architecture source references are pinned to that commit; the working tree also contains the current uncommitted frontend cleanup. Runtime deployment facts come from source and Compose/Kubernetes manifests; README prose is used only for operator commands and stated local-development behavior.

The diagram distinguishes the runnable local and Compose arrangements. Kubernetes manifests are documented below as a partial deployment shape, rather than presented as a complete browser-facing deployment. The OpenAI-compatible inference target is marked assumed because the provider client and default URL exist in code but the target runtime is not deployed by this repository.

## Components

| Component | Role / technology | Port or endpoint | Deployment and responsibility |
|---|---|---|---|
| Browser / API client | Dashboard user or REST client | HTTP(S) | Browser executes the client-side dashboard and calls the API with a workspace bearer key. |
| Next.js dashboard | Next.js 16, React 19, Bun | Local `localhost:3000`; Compose container `:3000` | UI fetches `/v1/models`, `/v1/usage`, `/ready`, `/v1/keys`, model routes, artifact routes, and chat completions. In Compose its API base is empty, so requests use the Caddy origin. |
| Caddy ingress | Caddy reverse proxy | Public host `80`, `443` in Compose | `/v1/*`, `/health`, `/ready`, `/docs`, and `/openapi.json` route to FastAPI; other paths route to the frontend. The proxy sets `flush_interval -1` for streamed API responses. |
| FastAPI gateway | FastAPI, SQLAlchemy async, Uvicorn, Python 3.12 | `8000` | REST API, workspace key authentication, model access, rate-limit enforcement, provider dispatch, dependency readiness, and Prometheus instrumentation. |
| Provider adapters | Python in-process objects | No separate port | `deterministic` generates a predictable response; `gguf` uses llama-cpp-python; `local_openai` uses HTTPX against a configured OpenAI-compatible endpoint. |
| OpenAI-compatible runtime | External/configured endpoint | Default base URL `http://127.0.0.1:11434/v1`; request path `/chat/completions` | Called only when a model selects `local_openai`. Ollama/vLLM are examples in provider documentation; no such server is defined in Compose or Kubernetes. |
| PostgreSQL | PostgreSQL 16 | `5432` | Stores `workspaces`, `api_keys`, `registered_models`, and `inference_logs`. Compose persists data in `pg_data`; the Kubernetes manifest creates one pod and a ClusterIP Service, without a PVC. |
| Redis | Redis 7 | `6379` | Fixed-window workspace rate counters (`ratelimit:{workspace_id}`), default 5 requests per 60 seconds. |
| MinIO | S3-compatible object storage | API `9000`; Compose console `9001` | Stores artifacts in the configured `routemymodel-artifacts` bucket under `quarantine/` and `validated/`. Compose persists `/data` in `minio_data`; Kubernetes has no volume claim. |
| Redpanda | Kafka-compatible broker | Compose internal `9092`, host-loopback `19092`; Kubernetes `9092` | Receives JSON events on `artifact.uploaded`, keyed by workspace ID. |
| Artifact validator | Python `aiokafka` consumer | No listening port | Consumer group `artifact-validator`; verifies the uploaded bytes' SHA-256 and promotes matching objects from quarantine to validated storage. |
| Alembic / dev seed | Alembic CLI and `python -m app.core.seed` | Operator-run command | Applies the PostgreSQL schema and optionally inserts development workspaces, keys, and a deterministic model. These commands are manual; they are not part of the API container entrypoint. |
| GitHub Actions | Hosted `ubuntu-latest` runner | GitHub-hosted | On push/PR to `main`, runs backend pytest and the frontend production build. The workflow contains no deployment job. |
| Google Fonts | `next/font/google` build dependency | HTTPS at build time | The Next.js build fetches Geist and Geist Mono and self-hosts the resulting assets. |

## APIs

All `/v1` routes are mounted by `app.main` and protected by `require_workspace` unless stated otherwise. Authentication hashes the bearer token with SHA-256 and looks up an active key in PostgreSQL; a key identifies a workspace, not an end user.

| Method and route | Behavior |
|---|---|
| `GET /v1/models` | List models owned by the workspace plus public models. |
| `POST /v1/models` | Register a private/public model with `deterministic`, `local_openai`, or `gguf` provider. |
| `PATCH /v1/models/{model_id}` | Update provider and/or public visibility; owner-only. |
| `DELETE /v1/models/{model_id}` | Delete an owned model. |
| `POST /v1/chat/completions` | OpenAI-compatible chat response JSON or `text/event-stream` when `stream=true`; checks model access and Redis limit before provider work, then writes usage logs. |
| `POST /v1/models/{model_id}/artifacts` | Multipart upload; owner-only even for public models; stores in quarantine and emits a Kafka event. |
| `GET /v1/models/{model_id}/artifacts` | List quarantine and validated artifacts accessible through model authorization. |
| `GET /v1/usage` | Return up to 50 most recent usage rows for the authenticated workspace. |
| `POST /v1/keys` | Create a workspace API key; persist only its hash and return the raw key once. |
| `GET /v1/keys` | List workspace key metadata. |
| `DELETE /v1/keys/{key_id}` | Revoke another key in the same workspace; refuses to revoke the authenticating key. |
| `GET /health` | Liveness response `{status: "ok"}`; does not check dependencies. |
| `GET /ready` | Checks PostgreSQL (`SELECT 1`), Redis (`PING`), and MinIO (`ListBuckets`); returns 200 or 503 with per-service status. |
| `GET /metrics` | Exposed by `prometheus-fastapi-instrumentator`; no scraper configuration exists in the repository, and Compose Caddy does not route this path. |
| `/docs`, `/openapi.json` | FastAPI API docs/schema; Caddy routes both to the backend in Compose. |

## Main flows

### Workspace authentication and catalog

The browser loads the dashboard, then requests `GET /v1/models` with `Authorization: Bearer …`. FastAPI hashes the key, queries active `api_keys`, and obtains a workspace principal. It then lists models where the owner matches that workspace or `is_public` is true. The browser receives JSON. In Compose, Caddy serves `/` from Next.js and forwards `/v1/*` to FastAPI; in local development the browser calls the API origin directly.

### Chat completion

`POST /v1/chat/completions` accepts `{model, messages, stream}`. The API checks the bearer key and model visibility in PostgreSQL, increments the workspace's Redis fixed-window counter, resolves the provider from `registered_models.provider`, and records successful provider/status/latency data in `inference_logs`.

The interactive diagram separates the provider choices so it does not imply that every request calls all adapters:

- **Deterministic:** in-process predictable output; no model service call.
- **OpenAI-compatible:** HTTPX posts to `{LOCAL_LLM_BASE_URL}/chat/completions` with bearer value `local`; the configured endpoint may return JSON or SSE. The default base URL is loopback `127.0.0.1:11434/v1`.
- **GGUF:** the backend lists `validated/` objects in MinIO, downloads a missing GGUF to `/tmp/rmm_gguf_cache`, and loads/executes it through llama-cpp-python in a worker thread. Loaded model objects are cached in the backend process.

For `stream=true`, FastAPI emits OpenAI-style SSE chunk frames and a final `data: [DONE]`. The usage row is inserted after the stream completes. Caddy configures `flush_interval -1` on its backend reverse proxy.

### Artifact upload and validation

The owner sends a multipart artifact to `POST /v1/models/{model_id}/artifacts`. The API checks ownership, computes SHA-256, ensures the bucket exists, writes `quarantine/{workspace_id}/{model_id}/{filename}`, and publishes an UTF-8 JSON event to Kafka topic `artifact.uploaded` using workspace ID as the message key. The worker consumes the event, reads the object, recomputes the digest, writes a matching file under `validated/`, and deletes the quarantine key. A mismatch raises and is logged; the worker does not promote that object. The API's artifact list reads both prefixes.

### Readiness and operational checks

The dashboard requests `/ready`; FastAPI checks PostgreSQL, Redis, and MinIO and returns 200 only if all checks pass, otherwise 503. `/health` is a separate liveness route used by the Compose health check and Kubernetes liveness probe. Kubernetes readiness probes call `/ready`. Prometheus metrics are exposed by the API instrumentation but no in-repository scraper is configured.

### API keys and models

`POST /v1/keys` creates a random token, hashes it with SHA-256, stores the hash, and returns the raw token in the create response. The API also supports key listing and revocation. Model registration, update, and deletion write PostgreSQL rows and require model ownership for updates/deletes. Development seed data is created only when an operator explicitly runs the seed module.

## Deployment modes

### Local development

README commands run frontend and API on the host and can run PostgreSQL, Redis, MinIO, and Redpanda through Compose. The frontend defaults to API base `http://127.0.0.1:8000`; backend defaults point to local ports. The Caddy node is hidden in this mode.

### Docker Compose

Compose runs frontend, backend, worker, PostgreSQL, Redis, MinIO, Redpanda, and Caddy. Backend/worker use Compose DNS names (`postgres`, `redis`, `minio`, `redpanda`). Caddy publishes ports 80 and 443. Other host-published ports bind to `127.0.0.1`. Set `SITE_ADDRESS` to a hostname for Caddy-managed HTTPS; the frontend build uses `SITE_URL` for absolute social metadata.

### Kubernetes manifests

The checked-in manifests define namespace `routemymodel`, a two-replica backend Deployment and Service, single-replica PostgreSQL/Redis/MinIO/Redpanda deployments and services, and a single artifact-validator Deployment. They do **not** define a frontend Deployment, Ingress, Caddy, persistent volumes, or a migration Job. Backend and worker refer to a `routemymodel-secrets` Secret that is not created by these files. No public browser ingress is therefore described by the checked-in Kubernetes YAML.

## Configuration and boundary notes

| Setting | Default / configured value | Used by |
|---|---|---|
| `DATABASE_URL` | local PostgreSQL URL; Compose overrides to `postgres:5432` | SQLAlchemy async engine and Alembic. |
| `REDIS_URL` | `redis://127.0.0.1:6379/0`; Compose overrides to `redis:6379/0` | Redis client and workspace limits. |
| `S3_ENDPOINT_URL` | `http://127.0.0.1:9000`; Compose/K8s use `http://minio:9000` | Boto3 S3 client. |
| `S3_BUCKET` | `routemymodel-artifacts` | Artifact storage and GGUF lookup. |
| `MAX_ARTIFACT_BYTES` | 512 MiB | Upload validation. |
| `LOCAL_LLM_BASE_URL` | `http://127.0.0.1:11434/v1` | OpenAI-compatible provider adapter. |
| `KAFKA_BOOTSTRAP_SERVERS` | `127.0.0.1:19092`; containers use `redpanda:9092` | Artifact publisher and consumer. |
| `KAFKA_ARTIFACT_TOPIC` | `artifact.uploaded` | Upload event producer and worker. |
| `NEXT_PUBLIC_API_BASE_URL` | `http://127.0.0.1:8000`; Compose build sets empty string | Browser-side dashboard requests. |
| `SITE_URL` | Project demo URL in Compose | Build-time metadata base for social preview image URLs. |

CORS defaults to the two local frontend origins; configured methods are GET, POST, DELETE, and OPTIONS. Same-origin Compose requests avoid cross-origin preflight for the dashboard. The model API includes PATCH, so cross-origin browser use depends on a deployment-specific CORS configuration that allows PATCH.

## Evidence

Source links below are pinned to commit `fc96bde`. Each interactive node and flow step also has source links in its detail panel.

| Area | Evidence |
|---|---|
| Frontend package, entry page, API calls, metadata/fonts | [`package.json`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/frontend/package.json#L1-L31), [`page.tsx`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/frontend/src/app/page.tsx#L1-L10), [API fetches](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/frontend/src/app/page.tsx#L99-L120), [`layout.tsx`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/frontend/src/app/layout.tsx#L1-L40) |
| API app, routes, health/ready/metrics | [`main.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/main.py#L24-L73), [`chat.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/api/v1/chat.py#L93-L163), [`models.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/api/v1/models.py#L12-L124), [`keys.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/api/v1/keys.py#L16-L92), [`usage.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/api/v1/usage.py#L13-L39) |
| Workspace authentication, model authorization, rate limits | [`auth.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/core/auth.py#L17-L73), [`ratelimit.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/core/ratelimit.py#L7-L24), [`config.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/core/config.py#L1-L30) |
| PostgreSQL models, connection, migrations | [`database.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/core/database.py#L1-L23), [`tenant.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/models/tenant.py#L8-L46), [`usage model`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/models/usage.py#L8-L41), [`alembic/env.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/alembic/env.py#L14-L96) |
| Artifact API, object storage, Kafka publisher, validation worker | [`artifacts.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/api/v1/artifacts.py#L17-L78), [`storage.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/core/storage.py#L10-L89), [`events.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/core/events.py#L13-L31), [`artifact_validator.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/workers/artifact_validator.py#L11-L65) |
| Providers and runtime configuration | [`deterministic.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/providers/deterministic.py#L4-L26), [`gguf_local.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/providers/gguf_local.py#L13-L115), [`openai_compat.py`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/app/providers/openai_compat.py#L6-L71) |
| Compose/Caddy and image build | [`docker-compose.yml`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/docker/docker-compose.yml#L1-L157), [`Caddyfile`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/docker/Caddyfile#L1-L12), [`backend Dockerfile`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/backend/Dockerfile#L1-L17), [`frontend Dockerfile`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/frontend/Dockerfile#L1-L15) |
| Kubernetes deployments/services | [`10-backend.yaml`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/k8s/10-backend.yaml#L1-L67), [`20-backing-services.yaml`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/k8s/20-backing-services.yaml#L1-L152), [`30-worker.yaml`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/application/k8s/30-worker.yaml#L1-L25) |
| CI | [`.github/workflows/ci.yml`](https://github.com/ershubhamkrsahu/RouteMyModel/blob/fc96bde/.github/workflows/ci.yml#L1-L30) |

## Assumptions and validation limits

- The OpenAI-compatible endpoint process is an **assumed external deployment**: code makes the configured HTTP call, but this repository does not deploy that runtime. Its default URL is loopback from the backend process/container.
- Local development is represented as host-run frontend/API with backing services available at configured local endpoints, as documented in the README. The Compose mode uses only service names and ports configured in Compose.
- The architecture-diagram skill installation contained only `SKILL.md`; its referenced HTML template, `spec.js` linter, component library, and screenshot validator were absent from the skill directory and the searched home/workspace paths. This HTML implements the described flow player, evidence panel, mode toggle, keyboard controls, theme, fullscreen, and movable nodes as a self-contained file. Its graph references were checked against the pinned source commit and line ranges; the skill's own linter could not be run.
