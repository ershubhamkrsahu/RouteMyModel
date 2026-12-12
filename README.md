# RouteMyModel

A multi-tenant model registry and OpenAI-compatible inference gateway. RouteMyModel lets teams register models, issue workspace API keys, run chat completions, and upload GGUF artifacts through a quarantine and validation pipeline.

[![Open the live demo](https://img.shields.io/badge/demo-live-brightgreen)](https://routemymodel.137.23.54.37.sslip.io) [![API documentation](https://img.shields.io/badge/API-Swagger-85a3ff)](https://routemymodel.137.23.54.37.sslip.io/docs)

**Live demo:** [routemymodel.137.23.54.37.sslip.io](https://routemymodel.137.23.54.37.sslip.io) · **API docs:** [Swagger UI](https://routemymodel.137.23.54.37.sslip.io/docs)

## How it works

![RouteMyModel architecture](assets/diagrams/architecture.png)

Requests pass through Caddy to the Next.js UI or FastAPI API. The API authenticates workspace keys, checks model access, applies Redis rate limits, and routes inference to the configured provider. Model uploads take a separate asynchronous path: MinIO quarantine, a Redpanda event, SHA-256 validation, then promotion to validated storage.

## Diagrams

These previews are PNG screenshots. The linked `.excalidraw` files remain editable in Excalidraw or the VS Code Excalidraw extension.

### Inference request

![Inference request flow](assets/diagrams/inference-flow.png)

[Open the editable inference diagram](sequence-user.excalidraw)

A request is authenticated and checked against workspace model access before inference. Redis can reject over-limit requests with HTTP 429. The provider returns JSON or streams SSE tokens; usage and latency are recorded in PostgreSQL.

### Artifact validation

![Artifact validation flow](assets/diagrams/artifact-pipeline.png)

[Open the editable artifact diagram](sequence-admin.excalidraw)

Uploads are stored in quarantine and validated by a background worker. A matching digest promotes the file; a mismatch stops promotion and leaves the file quarantined for inspection.

### Workspace permissions

![Workspace access](assets/diagrams/workspace-access.png)

[Open the editable workspace access diagram](use-case.excalidraw)

Every valid key has the same workspace scope. Model ownership controls who can manage private models and upload artifacts; the API does not separate users from admins.

## Features

- **Workspace isolation:** API keys are stored as SHA-256 hashes. Private model access is limited to the owning workspace.
- **OpenAI-compatible inference:** `POST /v1/chat/completions` supports JSON and server-sent event (SSE) responses.
- **Provider routing:** deterministic demo provider, OpenAI-compatible local endpoints (such as Ollama or vLLM), and local GGUF inference.
- **Artifact validation:** uploads go to MinIO quarantine, publish an `artifact.uploaded` event to Redpanda, and are promoted after SHA-256 verification.
- **Rate limiting:** Redis enforces per-workspace request limits.
- **Usage and health:** usage logs, `/health`, `/ready`, and Prometheus `/metrics` endpoints.
- **Deployment options:** Docker Compose with Caddy, plus Kubernetes manifests for `kind`.

## Technology

| Area | Stack |
| --- | --- |
| Web app | Next.js 16, React 19, Tailwind CSS 4, Bun |
| API | FastAPI, SQLAlchemy async, Alembic |
| Data | PostgreSQL 16, Redis 7, MinIO |
| Artifact events | Redpanda (Kafka API) and a Python validation worker |
| Inference | llama-cpp-python, OpenAI-compatible HTTP providers, deterministic demo provider |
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

Open the UI at [http://127.0.0.1](http://127.0.0.1) and the API docs at [http://127.0.0.1/docs](http://127.0.0.1/docs). Seeded demo keys are for local development only.

For HTTPS, set `SITE_ADDRESS` in `application/docker/.env` to a public hostname and allow inbound ports 80 and 443. Caddy obtains and renews the TLS certificate.

### Local development

Start the backing services:

```bash
cd application/docker
docker compose up -d --wait postgres redis minio redpanda
```

In another terminal, install and start the API and artifact worker:

```bash
cd application/backend
uv sync
uv run alembic upgrade head
uv run python -m app.core.seed
uv run uvicorn app.main:app --reload
```

Run the worker in a separate terminal:

```bash
cd application/backend
uv run python -m app.workers.artifact_validator
```

Start the web app in another terminal:

```bash
cd application/frontend
bun install
bun dev
```

The local UI runs at [http://localhost:3000](http://localhost:3000). It calls the API at `http://127.0.0.1:8000` by default; set `NEXT_PUBLIC_API_BASE_URL` to change that address.

## Repository layout

```text
.
├── README.md
├── architecture.excalidraw       # Editable system map
├── sequence-user.excalidraw      # Editable inference flow
├── sequence-admin.excalidraw     # Editable artifact pipeline
├── use-case.excalidraw           # Editable workspace access
├── assets/diagrams/                # PNG previews embedded above
└── application/
    ├── backend/                  # FastAPI API, providers, worker, migrations and tests
    ├── frontend/                 # Next.js dashboard
    ├── docker/                   # Compose stack, Caddy config and environment example
    └── k8s/                      # Kubernetes manifests
```

## Kubernetes

The manifests target a local `kind` cluster. Apply the namespace, API, backing services, and worker:

```bash
kubectl apply -f application/k8s/00-namespace.yaml
kubectl apply -f application/k8s/10-backend.yaml
kubectl apply -f application/k8s/20-backing-services.yaml
kubectl apply -f application/k8s/30-worker.yaml
kubectl -n routemymodel wait --for=condition=ready pod -l app=backend --timeout=120s
```

## Checks

```bash
uv --directory application/backend run pytest -v
bun run --cwd application/frontend build
bun run --cwd application/frontend lint
```

The GitHub Actions workflow runs the backend tests and frontend build on pushes and pull requests.
