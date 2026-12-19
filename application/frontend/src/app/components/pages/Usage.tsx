"use client";

import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Workspace Activity
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Usage</h1>
          <p className="text-sm text-muted-foreground">
            Recent inference requests for this workspace.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={exportRows}
          disabled={!rows.length}
        >
          Export visible rows
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="w-52">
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
        </div>
        <div className="w-48">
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
        </div>
        <span className="text-xs font-mono text-muted-foreground">
          {rows.length} requests
        </span>
      </div>

      {resource.error && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>{resource.error}</span>
            <Button type="button" size="sm" variant="outline" onClick={resource.reload}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {rows.length ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Request latency (ms)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="relative pl-14">
              <div className="absolute inset-y-0 left-0 flex flex-col justify-between text-xs font-mono text-muted-foreground">
                <span>{peak} ms</span>
                <span>0 ms</span>
              </div>
              <div
                className="flex h-40 items-end justify-around gap-1 border-b"
                aria-label="Request latency, oldest to newest"
              >
                {plotted.map((row) => (
                  <button
                    type="button"
                    key={row.id}
                    className="min-w-1 flex-1 max-w-9 rounded-t bg-primary/80 transition-opacity hover:opacity-100 focus-visible:opacity-100"
                    style={{
                      height: `${latencyPercent(row.latency_ms, peak)}%`,
                    }}
                    title={`${row.model_id} · ${row.latency_ms} ms · HTTP ${row.status_code} · ${date(row.created_at)}`}
                    aria-label={`${row.model_id}, ${row.latency_ms} milliseconds, HTTP ${row.status_code}, ${date(row.created_at)}. Filter to this model.`}
                    onClick={() => setModel(row.model_id)}
                  />
                ))}
              </div>
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Request order → (click a bar to filter by model)
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No latency data for this view.
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Model</TableHead>
              <TableHead className="hidden sm:table-cell">Runtime</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Latency</TableHead>
              <TableHead className="hidden sm:table-cell">Mode</TableHead>
              <TableHead className="hidden md:table-cell">Time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {resource.loading ? (
              <TableRow>
                <TableCell colSpan={6}>
                  <Skeleton className="h-36 w-full" aria-label="Loading usage" />
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <code className="font-mono text-xs" title={row.model_id}>
                      {row.model_id}
                    </code>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-muted-foreground">
                    {row.provider}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        row.status_code < 400 ? "secondary" : "destructive"
                      }
                    >
                      {row.status_code < 400 ? "Completed" : "Failed"} ·{" "}
                      {row.status_code}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.latency_ms} ms
                  </TableCell>
                  <TableCell className="hidden sm:table-cell text-muted-foreground">
                    {row.stream ? "Streaming" : "JSON"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-muted-foreground">
                    {date(row.created_at)}
                  </TableCell>
                </TableRow>
              ))
            )}
            {!resource.loading && !rows.length && (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="py-8 text-center text-muted-foreground"
                >
                  No requests match this view.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <p className="text-xs text-muted-foreground">
        Filters and export apply to the latest 50 recorded requests. Token
        counts and per-key usage are not currently recorded.
      </p>
    </div>
  );
}
