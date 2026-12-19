# RouteMyModel

RouteMyModel is a multi-tenant model registry and OpenAI-compatible inference gateway. Teams can register models, manage workspace API keys, run chat completions, and upload GGUF artifacts for validation.

[![Live demo](https://img.shields.io/badge/demo-live-brightgreen)](https://routemymodel.137.23.54.37.sslip.io) [![API docs](https://img.shields.io/badge/API-Swagger-85a3ff)](https://routemymodel.137.23.54.37.sslip.io/docs)

**Demo:** [routemymodel.137.23.54.37.sslip.io](https://routemymodel.137.23.54.37.sslip.io) · **API reference:** [Swagger UI](https://routemymodel.137.23.54.37.sslip.io/docs)

## System overview

![RouteMyModel system architecture](diagrams/architecture.png)

The diagram shows the two main paths through the platform:

- **Inference:** A browser or API client reaches the FastAPI service through Caddy. FastAPI authenticates the workspace key, checks model access, applies a Redis rate limit, and routes the request to the selected provider. PostgreSQL stores workspace keys, model records, and usage logs.
- **Model artifacts:** An administrator uploads a GGUF file. MinIO holds it in quarantine while Redpanda signals the validation worker. The worker checks the SHA-256 digest and promotes a matching file to validated storage.

## Inference request

![Inference request flow](diagrams/inference-flow.png)

The client sends a prompt and workspace API key to `POST /v1/chat/completions`. FastAPI validates the key and workspace access first. Redis can reject a request with HTTP 429 when the workspace is over its rate limit. Otherwise, the provider generates a response as a regular response or an SSE token stream. PostgreSQL records the usage and latency for `GET /v1/usage`.

Available providers are local GGUF inference, OpenAI-compatible local endpoints such as Ollama or vLLM, and a deterministic provider for demos and smoke tests.

## Artifact validation

![Artifact validation flow](diagrams/artifact-pipeline.png)

The upload endpoint checks that the workspace owns the model before storing the file in MinIO quarantine. It publishes an `artifact.uploaded` event to Redpanda. The worker reads the file and verifies its SHA-256 digest:

- When the digest matches, the worker moves the file to `validated/`, where the GGUF provider can use it.
- When the digest does not match, promotion stops and the file remains in quarantine. The worker logs the validation failure.

## Workspace access

![Workspace access and ownership](diagrams/workspace-access.png)

An API key identifies a workspace, not an individual user. Every valid key has the same workspace-level capabilities: browsing models, running completions, reviewing usage, managing workspace keys, and managing models owned by that workspace.

Model ownership sets the access boundary. A workspace can manage its private models and upload their artifacts. Other authorized workspaces can call public models. The API does not currently define separate user and administrator roles.

## Features

- Workspace-scoped API keys stored as SHA-256 hashes
- Private and public model registration with owner checks
- OpenAI-compatible chat completions with regular and SSE responses
- Provider routing for GGUF, OpenAI-compatible local services, and deterministic demos
- Quarantined artifact uploads with asynchronous SHA-256 verification
- Per-workspace Redis rate limiting
- Usage logs, readiness checks, health endpoint, and Prometheus metrics
- Docker Compose deployment with Caddy, plus Kubernetes manifests for `kind`

## Technology

| Area | Stack |
| --- | --- |
| Web app | Next.js 16, React 19, Tailwind CSS 4, Bun |
| API | FastAPI, SQLAlchemy async, Alembic |
| Data and storage | PostgreSQL 16, Redis 7, MinIO |
| Artifact events | Redpanda (Kafka API) and a Python validation worker |
| Inference | llama-cpp-python and OpenAI-compatible HTTP providers |
| Deployment | Docker Compose, Caddy, Kubernetes (`kind`) |

## Run locally

### Full stack with Docker Compose

```bash
cd application/docker
cp .env.example .env
docker compose up -d --build --wait
docker compose exec backend uv run --no-dev alembic upgrade head
docker compose exec backend uv run --no-dev python -m app.core.seed
```

Open the dashboard at [http://127.0.0.1](http://127.0.0.1) and API docs at [http://127.0.0.1/docs](http://127.0.0.1/docs). Seeded keys are for local development only.

To enable HTTPS, set `SITE_ADDRESS` in `application/docker/.env` to a public hostname and allow inbound ports 80 and 443. Caddy obtains and renews the TLS certificate.

### Run services separately

Start PostgreSQL, Redis, MinIO, and Redpanda:

```bash
cd application/docker
docker compose up -d --wait postgres redis minio redpanda
```

Set up and start the API:

```bash
cd application/backend
uv sync
uv run alembic upgrade head
uv run python -m app.core.seed
uv run uvicorn app.main:app --reload
```

Run the artifact worker in another terminal:

```bash
cd application/backend
uv run python -m app.workers.artifact_validator
```

Start the dashboard in another terminal:

```bash
cd application/frontend
bun install
bun dev
```

The dashboard runs at [http://localhost:3000](http://localhost:3000) and uses `http://127.0.0.1:8000` for the API by default. Set `NEXT_PUBLIC_API_BASE_URL` to use a different API origin.

## Kubernetes

The manifests target a local `kind` cluster:

```bash
kubectl apply -f application/k8s/00-namespace.yaml
kubectl apply -f application/k8s/10-backend.yaml
kubectl apply -f application/k8s/20-backing-services.yaml
kubectl apply -f application/k8s/30-worker.yaml
kubectl -n routemymodel wait --for=condition=ready pod -l app=backend --timeout=120s
```

## Repository layout

```text
.
├── README.md
├── diagrams/                 # PNG diagrams shown above
└── application/
    ├── backend/              # API, inference providers, worker, migrations, tests
    ├── frontend/             # Next.js dashboard
    ├── docker/               # Compose stack, Caddy config, environment example
    └── k8s/                  # Kubernetes manifests
```

## Checks

```bash
uv --directory application/backend run pytest -v
bun run --cwd application/frontend build
bun run --cwd application/frontend lint
```

GitHub Actions runs the backend tests and frontend build on pushes and pull requests.

## Platform redesign branch

See [migration and operations](application/verification/RUNBOOK.md) before upgrading an existing
installation. The update introduces server-managed workspace connections, key expiration and rotation,
model lifecycle cleanup, generation-scoped artifacts, and six redesigned frontend pages.

Do not start the new worker against the old database schema. Run Alembic migrations with old API/worker
writers stopped. Production requires HTTPS, `SESSION_SECURE=true`, and an explicit allowed browser
origin in `CORS_ORIGINS`. Existing bearer clients remain supported.
