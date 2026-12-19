"use client";
import { useState } from "react";
import { useResource, type Usage as UsageRow, date } from "../data";
export default function Usage() {
  const [now] = useState(Date.now);
  const resource = useResource<UsageRow[]>("/usage", []);
  const [model, setModel] = useState("");
  const [days, setDays] = useState("all");
  const rows = resource.data.filter(
    (row) =>
      (!model || row.model_id === model) &&
      (days === "all" ||
        new Date(row.created_at).getTime() >= now - Number(days) * 86400000),
  );
  function exportRows() {
    const csv = [
      "model,provider,status,latency_ms,created_at",
      ...rows.map((r) =>
        [
          r.model_id,
          r.provider,
          String(r.status_code),
          String(r.latency_ms),
          r.created_at,
        ]
          .map(
            (value) =>
              `"${(/^[=+@-]/.test(value) ? "'" : "") + value.replaceAll('"', '""')}"`,
          )
          .join(","),
      ),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "routemymodel-usage.csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <div className="page-title">
        <div>
          <h1>Usage</h1>
          <p>Recent inference requests for this workspace.</p>
        </div>
        <button onClick={exportRows} disabled={!rows.length}>
          Export visible rows
        </button>
      </div>
      <div className="toolbar">
        <select
          aria-label="Filter by model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          <option value="">All models</option>
          {[...new Set(resource.data.map((r) => r.model_id))].map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
        <select
          aria-label="Date range"
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          <option value="all">All recent requests</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <span className="muted">{rows.length} requests</span>
      </div>
      {resource.error && (
        <p className="error" role="alert">
          {resource.error}
          <button onClick={resource.reload}>Retry</button>
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th className="hide-small">Runtime</th>
              <th>Status</th>
              <th>Latency</th>
              <th className="hide-small">Mode</th>
              <th className="hide-medium">Time</th>
            </tr>
          </thead>
          <tbody>
            {resource.loading ? (
              <tr>
                <td colSpan={6}>
                  <div className="skeleton" />
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <code>{r.model_id}</code>
                  </td>
                  <td className="hide-small">{r.provider}</td>
                  <td>
                    <span
                      className={r.status_code < 400 ? "success" : "error-text"}
                    >
                      {r.status_code < 400 ? "Completed" : "Failed"} ·{" "}
                      {r.status_code}
                    </span>
                  </td>
                  <td>{r.latency_ms} ms</td>
                  <td className="hide-small">
                    {r.stream ? "Streaming" : "JSON"}
                  </td>
                  <td className="hide-medium">{date(r.created_at)}</td>
                </tr>
              ))
            )}
            {!resource.loading && !rows.length && (
              <tr>
                <td colSpan={6} className="empty">
                  No requests match this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="table-caption">
        Filters and export apply to the latest 50 recorded requests. Token
        counts and per-key usage are not currently recorded.
      </p>
    </>
  );
}
