# RouteMyModel

**RouteMyModel** is a multi-tenant AI model registry, quarantined artifact pipeline, and OpenAI-compatible inference gateway with a Next.js control plane.

- **Live Public Demo:** https://routemymodel.137.23.54.37.sslip.io
- **Swagger API Docs:** https://routemymodel.137.23.54.37.sslip.io/docs
- **Excalidraw Diagrams** (open in [Excalidraw](https://excalidraw.com) or the VS Code Excalidraw extension):
  - [architecture.excalidraw](./architecture.excalidraw) — Full System Architecture
  - [use-case.excalidraw](./use-case.excalidraw) — UML Use Case Diagram
  - [sequence-user.excalidraw](./sequence-user.excalidraw) — Sequence Diagram (Workspace User / Employee)
  - [sequence-admin.excalidraw](./sequence-admin.excalidraw) — Sequence Diagram (Workspace Admin / Owner)

---

## Architecture Overview

```text
Browser / API Client (HTTPS + Bearer rmm_*)
        │
        ▼
  Caddy Reverse Proxy (Auto-TLS via Let's Encrypt)
   ├── /*         ──▶ Next.js 16 Frontend (:3000)
   └── /v1/*      ──▶ FastAPI Backend (:8000)
                       ├── Auth & Tenant ACL ──▶ PostgreSQL 16 (Alembic)
                       ├── Rate Limiter      ──▶ Redis 7 (429 before inference)
                       ├── Inference Router
                       │     ├── gguf          ──▶ llama-cpp-python (MinIO validated/*.gguf)
                       │     ├── local_openai  ──▶ Ollama / vLLM / llama-server
                       │     └── deterministic ──▶ Echo provider (CI / smoke tests)
                       └── Artifact Upload   ──▶ MinIO quarantine/
                                                  │
                                                  ▼ (artifact.uploaded)
                                              Redpanda (Kafka API)
                                                  │
                                                  ▼
                                        artifact-validator worker
                                        (SHA-256 check -> MinIO validated/)
```

---

## Key Features

- **Workspace Isolation & API Keys:** `SHA-256` hashed Bearer keys (`rmm_*`), `POST / GET / DELETE /v1/keys`, and strict private-model ownership checks (`403 Forbidden` before any inference or storage work runs).
- **Rate Limiting:** Redis fixed-window per-workspace rate limiting returning `429 Too Many Requests` before invoking inference providers.
- **OpenAI-Compatible Inference:** `POST /v1/chat/completions` supporting both JSON responses and live SSE (`data: ...` / `data: [DONE]`) streaming across `gguf`, `local_openai`, and `deterministic` providers.
- **Quarantined Artifact Pipeline:** Model weights upload to MinIO `quarantine/{workspace}/{model}/{file}`, publish an `artifact.uploaded` event to Redpanda, and are asynchronously SHA-256 verified and promoted to `validated/` by `artifact-validator`.
- **Usage & Observability:** Per-request `InferenceLog` persistence (`GET /v1/usage`), readiness probe (`GET /ready`), and Prometheus metrics (`GET /metrics`).
- **Multi-Arch Deployment:** Tested on both `x86_64` and `aarch64` (OCI Ampere A1) via Docker Compose + Caddy TLS and Kubernetes (`kind`) manifests.

---

## Repository Structure

```text
.
├── architecture.excalidraw         # Full system design diagram (Excalidraw v2)
├── .github/workflows/ci.yml        # CI: backend pytest + frontend Next.js build
└── application/
    ├── backend/                    # FastAPI, SQLAlchemy async, Alembic, Redpanda worker, llama-cpp-python
    │   ├── app/
    │   │   ├── api/v1/             # chat, models, artifacts, keys, usage
    │   │   ├── core/               # auth, config, database, events, ratelimit, redis, seed, storage
    │   │   ├── models/             # tenant & usage ORM models
    │   │   ├── providers/          # deterministic, openai_compat, gguf_local
    │   │   └── workers/            # artifact_validator (Kafka consumer)
    │   ├── alembic/                # Database migrations
    │   └── tests/                  # 21 pytest contract & unit tests
    ├── frontend/                   # Next.js 16 + React 19 + Tailwind CSS v4 (Bun)
    ├── docker/                     # 8-container Compose stack + Caddyfile + .env.example
    └── k8s/                        # Kubernetes manifests (namespace, backend, backing services, worker)
```

---

## Quickstart

### 1. Full Stack with Docker Compose
```bash
cd application/docker
cp .env.example .env
docker compose up -d --build --wait
docker compose exec backend uv run --no-dev alembic upgrade head
docker compose exec backend uv run --no-dev python -m app.core.seed
```
- UI: `http://127.0.0.1`
- API Docs: `http://127.0.0.1/docs`
- Seeded Demo Keys: `rmm_ws_alpha_key` (`ws-alpha`) and `rmm_ws_beta_key` (`ws-beta`)

For public HTTPS with Caddy + Let's Encrypt, set `SITE_ADDRESS=routemymodel.<YOUR_IP>.sslip.io` in `application/docker/.env` and ensure ports `80` and `443` are open.

### 2. Local Development (Backend + Frontend)
Start backing services (`postgres`, `redis`, `minio`, `redpanda`):
```bash
cd application/docker
docker compose up -d --wait postgres redis minio redpanda
```
Run backend & worker:
```bash
cd application/backend
uv sync
uv run alembic upgrade head
uv run python -m app.core.seed
uv run uvicorn app.main:app --reload
# In a second terminal:
uv run python -m app.workers.artifact_validator
```
Run frontend:
```bash
cd application/frontend
bun install
bun dev
```

### 3. Kubernetes (`kind`)
```bash
kubectl apply -f application/k8s/00-namespace.yaml
kubectl apply -f application/k8s/10-backend.yaml
kubectl apply -f application/k8s/20-backing-services.yaml
kubectl apply -f application/k8s/30-worker.yaml
kubectl -n routemymodel wait --for=condition=ready pod -l app=backend --timeout=120s
```

---

## Testing & Verification

```bash
# Backend unit & contract tests (21 tests)
uv --directory application/backend run pytest -v

# Frontend production build & lint
bun run --cwd application/frontend build
bun run --cwd application/frontend lint
```
