# RouteMyModel Web App

The Next.js dashboard for the [RouteMyModel](../../README.md) model registry and inference gateway.

- **Live demo:** [routemymodel.137.23.54.37.sslip.io](https://routemymodel.137.23.54.37.sslip.io)
- **API docs:** [Swagger UI](https://routemymodel.137.23.54.37.sslip.io/docs)
- **Architecture and screenshots:** [project README](../../README.md#how-it-works)

The dashboard lets a workspace browse models, manage its model artifacts and API keys, try JSON or streaming chat completions, and inspect usage logs.

## Local development

Start the backend and its dependencies by following the [project quickstart](../../README.md#local-development), then run:

```bash
bun install
bun dev
```

Open [http://localhost:3000](http://localhost:3000). By default, the browser sends API requests through the dashboard origin (`/v1/...`), which keeps the HttpOnly session cookie same-site when you use either `localhost` or `127.0.0.1`. Set `NEXT_PUBLIC_API_BASE_URL` before starting or building the app to use another API origin. Leave it empty when the app and API are served through the same reverse proxy.

## Production build

```bash
bun run build
bun run start
```

The Docker Compose setup builds and serves this frontend alongside the API. See the root README for full-stack Docker and Kubernetes instructions.
