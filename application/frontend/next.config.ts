import type { NextConfig } from "next";

// Local development proxies browser API calls through the frontend origin so
// the HttpOnly session cookie is set on the same site the dashboard runs on.
// Docker deployments can point this at the backend service by setting
// API_PROXY_TARGET; Caddy otherwise routes /v1 directly to the backend.
const apiProxyTarget = (
  process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: "/v1/:path*", destination: `${apiProxyTarget}/v1/:path*` },
      { source: "/ready", destination: `${apiProxyTarget}/ready` },
      { source: "/health", destination: `${apiProxyTarget}/health` },
      { source: "/docs", destination: `${apiProxyTarget}/docs` },
      { source: "/docs/:path*", destination: `${apiProxyTarget}/docs/:path*` },
      {
        source: "/openapi.json",
        destination: `${apiProxyTarget}/openapi.json`,
      },
    ];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
