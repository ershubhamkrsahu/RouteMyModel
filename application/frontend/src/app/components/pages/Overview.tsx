"use client";

import Link from "next/link";
import { ArrowUpRight, Box, KeyRound, Plus, Terminal } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type Model, type Usage, useResource } from "../data";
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
  const routes = models.data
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
            Model operations at a glance.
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
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Workspace metrics"
      >
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Accessible models</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {models.loading ? "—" : models.data.length}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            catalog
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Recent requests</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {usage.loading ? "—" : usage.data.length}
              <span className="ml-1 text-base font-normal text-muted-foreground">
                req
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            latest 50
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Average latency</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {average === null ? "—" : average}
              {average !== null && (
                <span className="ml-1 text-base font-normal text-muted-foreground">
                  ms
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            recorded requests
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Recorded errors</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {usage.loading ? "—" : errors}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            status ≥ 400
          </CardContent>
        </Card>
      </section>

      <p className="text-xs text-muted-foreground">
        Request metrics cover the latest {usage.data.length} recorded requests,
        up to 50. Token totals are not recorded.
      </p>

      {!models.loading && !models.data.length && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <Box className="size-8 text-muted-foreground" />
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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">
              Recent requests
            </h2>
            <Link
              className="text-sm font-medium text-muted-foreground hover:text-foreground"
              href="/usage"
            >
              View usage →
            </Link>
          </div>
          <Card className="overflow-hidden py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Model</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Latency</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usage.data.slice(0, 8).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <code className="font-mono text-xs" title={row.model_id}>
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
                          : `Error ${row.status_code}`}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.latency_ms} ms
                    </TableCell>
                  </TableRow>
                ))}
                {!usage.data.length && (
                  <TableRow>
                    <TableCell
                      colSpan={3}
                      className="py-8 text-center text-muted-foreground"
                    >
                      No requests recorded.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </section>

        <aside className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold tracking-tight">
                Recent models
              </h2>
              <Link
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
                href="/models"
              >
                Catalog →
              </Link>
            </div>
            <div className="space-y-2">
              {routes.length ? (
                routes.map((model) => (
                  <Card key={model.id} className="p-2.5">
                    <div className="flex items-center gap-3">
                      <ModelArtwork
                        workspaceId={connection.workspace_id}
                        modelId={model.id}
                        mini
                      />
                      <span
                        className="truncate text-sm font-medium"
                        title={model.id}
                      >
                        {model.id}
                      </span>
                    </div>
                  </Card>
                ))
              ) : (
                <Card className="p-4 text-sm text-muted-foreground">
                  No active models
                </Card>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-lg font-semibold tracking-tight">
              Workspace tools
            </h2>
            <div className="space-y-2">
              <Link
                href="/models"
                className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-accent"
              >
                <Box className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">Model catalog</div>
                  <div className="text-xs text-muted-foreground">
                    Manage runtimes and artifacts
                  </div>
                </div>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </Link>
              <Link
                href="/playground"
                className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-accent"
              >
                <Terminal className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">Playground</div>
                  <div className="text-xs text-muted-foreground">
                    Test a model with a prompt
                  </div>
                </div>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </Link>
              <Link
                href="/keys"
                className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-accent"
              >
                <KeyRound className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">API access</div>
                  <div className="text-xs text-muted-foreground">
                    Create and manage credentials
                  </div>
                </div>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
