# RouteMyModel product context

RouteMyModel is a multi-tenant model registry and OpenAI-compatible inference gateway. Workspace operators use the web dashboard to register models, manage model artifacts, try inference, manage workspace API keys, and inspect recent request outcomes.

The primary repeated work is operational: confirm model and request state, find a model or request that needs attention, and move into the relevant management or testing task. The dashboard also supports first-time setup by creating a workspace and its first API key.

## Confirmed capabilities and constraints

- The browser dashboard is built with Next.js 16, React 19, Tailwind CSS 4, and existing shadcn-style primitives. Existing routes are Overview, Models, Playground, Usage, API keys, and Settings.
- Workspace access uses server-managed browser sessions associated with workspace API keys. A workspace has no individual user roles; every key has workspace-wide capabilities.
- Models can use local GGUF, deterministic, or OpenAI-compatible providers. GGUF artifacts are validated asynchronously before inference.
- Usage exposes the latest 50 recorded requests. Token totals and per-key usage are not recorded, so interface summaries must not imply broader analytics.
- The existing UI supports light and dark themes, keyboard-operable controls, and narrow-screen layouts. Keep these behaviors and existing working flows intact when changing presentation.
- Product facts are drawn from the repository README, frontend README, platform redesign work log, and current frontend routes/components. The user confirmed this operator-focused context on 2026-12-20.

## Open decisions

- No separate brand guide or user research is present. Treat the existing RouteMyModel name, local artwork, and working interface conventions as evidence; do not invent customer claims or additional product capabilities.
- The operator dashboard is the requested optimization scope. Specific team roles and deployment-specific service-level expectations are not defined.
