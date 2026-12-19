"use client";

import { useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Window,
} from "@bruceblay/materia-ui";
import { useResource, type Usage as UsageRow, date } from "../data";
import { latencyPercent } from "../../lib/visual";
import Select from "../Select";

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
  const plotted = [...rows].reverse();
  const peak = plotted.reduce(
    (max, row) => Math.max(max, row.latency_ms ?? 0),
    0,
  );

  function exportRows() {
    const csv = [
      "model,provider,status,latency_ms,created_at",
      ...rows.map((row) =>
        [
          row.model_id,
          row.provider,
          String(row.status_code),
          String(row.latency_ms),
          row.created_at,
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
      <div className="page-head">
        <div>
          <span className="eyebrow">WORKSPACE ACTIVITY</span>
          <h1>Usage</h1>
          <p>Recent inference requests for this workspace.</p>
        </div>
        <div className="actions">
          <Button
            type="button"
            size="sm"
            onClick={exportRows}
            disabled={!rows.length}
          >
            Export visible rows
          </Button>
        </div>
      </div>

      <div className="toolbar-inline">
        <Select
          label="Filter by model"
          value={model}
          onChange={setModel}
          options={[
            { value: "", label: "All models" },
            ...[...new Set(resource.data.map((row) => row.model_id))].map(
              (id) => ({ value: id, label: id }),
            ),
          ]}
        />
        <Select
          label="Date range"
          value={days}
          onChange={setDays}
          options={[
            { value: "all", label: "All recent requests" },
            { value: "1", label: "Last 24 hours" },
            { value: "7", label: "Last 7 days" },
            { value: "30", label: "Last 30 days" },
          ]}
        />
        <span className="result-count" style={{ margin: 0 }}>
          {rows.length} requests
        </span>
      </div>

      {resource.error && (
        <Alert variant="destructive" style={{ marginBottom: 18 }}>
          <AlertDescription>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <span>{resource.error}</span>
              <Button type="button" size="sm" onClick={resource.reload}>
                Retry
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {rows.length ? (
        <Window className="chart-wrap">
          <div className="chart-title">Request latency (ms)</div>
          <div className="chart-scale">
            <span>{peak} ms</span>
            <span>0 ms</span>
          </div>
          <div
            className="chart"
            aria-label="Request latency, oldest to newest"
          >
            {plotted.map((row) => (
              <button
                type="button"
                className="chart-bar"
                key={row.id}
                style={{
                  height: `${latencyPercent(row.latency_ms, peak)}%`,
                }}
                title={`${row.model_id} · ${row.latency_ms} ms · HTTP ${row.status_code} · ${date(row.created_at)}`}
                aria-label={`${row.model_id}, ${row.latency_ms} milliseconds, HTTP ${row.status_code}, ${date(row.created_at)}. Filter to this model.`}
                onClick={() => setModel(row.model_id)}
              />
            ))}
          </div>
          <div className="chart-axis">
            Request order → (click a bar to filter by model)
          </div>
        </Window>
      ) : (
        <Window className="chart-empty">No latency data for this view.</Window>
      )}

      <Window flush className="table-wrap">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Model</TableHead>
              <TableHead className="hide-small">Runtime</TableHead>
              <TableHead>Status</TableHead>
              <TableHead numeric>Latency</TableHead>
              <TableHead className="hide-small">Mode</TableHead>
              <TableHead className="hide-medium">Time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {resource.loading ? (
              <TableRow>
                <TableCell colSpan={6}>
                  <Skeleton height={160} aria-label="Loading usage" />
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <code title={row.model_id}>{row.model_id}</code>
                  </TableCell>
                  <TableCell className="hide-small">{row.provider}</TableCell>
                  <TableCell>
                    <Badge
                      variant={row.status_code < 400 ? "cyan" : "destructive"}
                    >
                      {row.status_code < 400 ? "Completed" : "Failed"} ·{" "}
                      {row.status_code}
                    </Badge>
                  </TableCell>
                  <TableCell numeric>{row.latency_ms} ms</TableCell>
                  <TableCell className="hide-small">
                    {row.stream ? "Streaming" : "JSON"}
                  </TableCell>
                  <TableCell className="hide-medium">
                    {date(row.created_at)}
                  </TableCell>
                </TableRow>
              ))
            )}
            {!resource.loading && !rows.length && (
              <TableRow>
                <TableCell colSpan={6} className="table-empty">
                  No requests match this view.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Window>
      <p className="scope-note">
        Filters and export apply to the latest 50 recorded requests. Token
        counts and per-key usage are not currently recorded.
      </p>
    </>
  );
}
