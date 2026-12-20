"use client";

import Link from "next/link";
import { Box, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { type Model, type Usage, useResource, date } from "../data";
import { useWorkspace } from "../WorkspaceShell";
import ModelArtwork from "../ModelArtwork";

export default function Overview() {
  const { connection } = useWorkspace();
  const models = useResource<Model[]>("/models", []);
  const usage = useResource<Usage[]>("/usage", []);
  const errors = usage.data.filter((row) => row.status_code >= 400).length;
  const average = usage.data.length
    ? Math.round(
        usage.data.reduce((sum, row) => sum + row.latency_ms, 0) /
          usage.data.length,
      )
    : null;
  const activeModels = models.data
    .filter((model) => model.status === "active")
    .slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Workspace
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Overview</h1>
          <p className="text-sm text-muted-foreground">
            Recent inference activity and model status.
          </p>
        </div>
        <Link href="/models" className={buttonVariants()}>
          <Plus className="size-4" />
          Register model
        </Link>
      </div>

      {(models.error || usage.error) && (
        <Alert variant="destructive">
          <AlertDescription>{models.error || usage.error}</AlertDescription>
        </Alert>
      )}

      <section
        aria-label="Workspace metrics"
        className="grid grid-cols-2 divide-x divide-y overflow-hidden rounded-xl border bg-card sm:grid-cols-4 sm:divide-y-0"
      >
        <div className="px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">Models in catalog</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {models.loading || models.error ? "—" : models.data.length}
          </p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">Recent requests</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {usage.loading || usage.error ? "—" : usage.data.length}
          </p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">Average latency</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {usage.loading || usage.error || average === null
              ? "—"
              : `${average} ms`}
          </p>
        </div>
        <div className="px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">Request errors</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {usage.loading || usage.error ? "—" : errors}
          </p>
        </div>
      </section>

      <p className="-mt-4 text-xs text-muted-foreground">
        Request metrics cover up to the latest 50 recorded requests. Token
        totals are not recorded.
      </p>

      {!models.loading && !models.error && !models.data.length && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <Box className="size-7 text-muted-foreground" />
            <div className="space-y-1">
              <p className="font-semibold">Register your first model</p>
              <p className="text-sm text-muted-foreground">
                Choose a runtime, then upload a GGUF file or use the configured
                inference server.
              </p>
            </div>
            <Link className={buttonVariants()} href="/models">
              Open model catalog
            </Link>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="min-w-0 space-y-3" aria-labelledby="recent-requests">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 id="recent-requests" className="text-lg font-semibold tracking-tight">
                Recent requests
              </h2>
            </div>
            <Link
              className="shrink-0 text-sm font-medium text-muted-foreground hover:text-foreground"
              href="/usage"
            >
              View usage
            </Link>
          </div>
          <Card className="overflow-hidden py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Model</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Latency</TableHead>
                  <TableHead className="hidden md:table-cell text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usage.loading ? (
                  <TableRow>
                    <TableCell colSpan={4}>
                      <Skeleton className="h-36 w-full" aria-label="Loading recent requests" />
                    </TableCell>
                  </TableRow>
                ) : (
                  usage.data.slice(0, 8).map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <code className="block max-w-44 truncate font-mono text-xs" title={row.model_id}>
                          {row.model_id}
                        </code>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            row.status_code < 400 ? "secondary" : "destructive"
                          }
                        >
                          {row.status_code < 400
                            ? "Completed"
                            : `Error · ${row.status_code}`}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.latency_ms} ms
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-right text-xs text-muted-foreground">
                        {date(row.created_at)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
                {!usage.loading && !usage.error && !usage.data.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="whitespace-normal py-8 text-center">
                      <p className="text-sm font-medium">No requests recorded yet</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {models.loading
                          ? "Checking for an active model…"
                          : activeModels.length
                            ? "Run a prompt to see inference activity here."
                            : "Register or activate a model before sending a prompt."}
                      </p>
                      {activeModels.length > 0 && (
                        <Link
                          href="/playground"
                          className="mt-3 inline-flex text-sm font-medium text-primary hover:underline"
                        >
                          Open playground
                        </Link>
                      )}
                    </TableCell>
                  </TableRow>
                )}
                {!usage.loading && usage.error && !usage.data.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="whitespace-normal py-8 text-center text-sm text-muted-foreground">
                      Request list unavailable.
                      <Link
                        href="/usage"
                        className="ml-1 font-medium text-primary hover:underline"
                      >
                        Retry in Usage
                      </Link>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </section>

        <aside className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">Active models</h2>
            <Link
              className="shrink-0 text-sm font-medium text-muted-foreground hover:text-foreground"
              href="/models"
            >
              Catalog
            </Link>
          </div>
          {models.loading ? (
            <Card className="space-y-3 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </Card>
          ) : activeModels.length ? (
            <Card className="divide-y p-1">
              {activeModels.map((model) => (
                <Link
                  key={model.id}
                  href={`/playground?model=${encodeURIComponent(model.id)}`}
                  className="flex min-w-0 items-center gap-3 rounded-lg p-2 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title={`Test ${model.id} in the playground`}
                >
                  <ModelArtwork
                    workspaceId={connection.workspace_id}
                    modelId={model.id}
                    mini
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {model.id}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {model.provider}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">Test</span>
                </Link>
              ))}
            </Card>
          ) : models.error ? (
            <Card className="p-4 text-sm text-muted-foreground">
              Model status unavailable
            </Card>
          ) : (
            <Card className="p-4 text-sm text-muted-foreground">
              No active models
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
