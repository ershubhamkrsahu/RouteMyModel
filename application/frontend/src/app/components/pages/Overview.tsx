"use client";

import Link from "next/link";
import {
  Alert,
  AlertDescription,
  Badge,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Window,
} from "@bruceblay/materia-ui";
import { type Model, type Usage, useResource } from "../data";
import { useWorkspace } from "../WorkspaceShell";
import Icon from "../Icon";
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
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">WORKSPACE</span>
          <h1>Overview</h1>
          <p>Model operations at a glance.</p>
        </div>
        <div className="actions">
          <Link href="/models" className="mako-button">
            <Icon name="plus" />
            Register model
          </Link>
        </div>
      </div>

      {(models.error || usage.error) && (
        <Alert variant="destructive" style={{ marginBottom: 20 }}>
          <AlertDescription>{models.error || usage.error}</AlertDescription>
        </Alert>
      )}

      <section className="metrics" aria-label="Workspace metrics">
        <Card className="metric-card">
          <span className="value numeric">
            {models.loading ? "—" : models.data.length}
          </span>
          <span className="label">Accessible models</span>
          <span className="scope">catalog</span>
        </Card>
        <Card className="metric-card">
          <span className="value numeric">
            {usage.loading ? "—" : usage.data.length}
            <span className="unit"> req</span>
          </span>
          <span className="label">Recent requests</span>
          <span className="scope">latest 50</span>
        </Card>
        <Card className="metric-card">
          <span className="value numeric">
            {average === null ? "—" : average}
            {average !== null && <span className="unit"> ms</span>}
          </span>
          <span className="label">Average latency</span>
          <span className="scope">recorded requests</span>
        </Card>
        <Card className="metric-card">
          <span className="value numeric">
            {usage.loading ? "—" : errors}
          </span>
          <span className="label">Recorded errors</span>
          <span className="scope">status ≥ 400</span>
        </Card>
      </section>

      <p className="scope-note">
        Request metrics cover the latest {usage.data.length} recorded requests,
        up to 50. Token totals are not recorded.
      </p>

      {!models.loading && !models.data.length && (
        <Window className="empty" style={{ marginBottom: 24 }}>
          <Icon name="models" size={28} />
          <strong>Register your first model</strong>
          <p className="muted">
            Choose a runtime, then upload a GGUF file or use the configured
            inference server.
          </p>
          <Link className="mako-button" href="/models">
            Open model catalog
          </Link>
        </Window>
      )}

      <div className="overview-columns">
        <section>
          <div className="subhead">
            <h2>Recent requests</h2>
            <Link className="text-button" href="/usage">
              View usage →
            </Link>
          </div>
          <Window flush className="table-wrap">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Model</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead numeric>Latency</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {usage.data.slice(0, 8).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <code title={row.model_id}>{row.model_id}</code>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.status_code < 400 ? "cyan" : "destructive"
                        }
                      >
                        {row.status_code < 400
                          ? "Completed"
                          : `Error ${row.status_code}`}
                      </Badge>
                    </TableCell>
                    <TableCell numeric>{row.latency_ms} ms</TableCell>
                  </TableRow>
                ))}
                {!usage.data.length && (
                  <TableRow>
                    <TableCell colSpan={3} className="table-empty">
                      No requests recorded.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Window>
        </section>

        <aside>
          <div className="subhead">
            <h2>Recent models</h2>
            <Link className="text-button" href="/models">
              Catalog →
            </Link>
          </div>
          <div className="recent-models">
            {routes.length ? (
              routes.map((model) => (
                <Window compact className="recent-model" key={model.id}>
                  <ModelArtwork
                    workspaceId={connection.workspace_id}
                    modelId={model.id}
                    mini
                  />
                  <span title={model.id}>{model.id}</span>
                </Window>
              ))
            ) : (
              <Window compact className="muted">
                No active models
              </Window>
            )}
          </div>

          <div className="quick-actions">
            <h2 className="section-title">Workspace tools</h2>
            <Link href="/models" className="mako-window mako-window--compact">
              <Icon name="models" />
              <span>
                <strong>Model catalog</strong>
                <span>Manage runtimes and artifacts</span>
              </span>
              <Icon name="arrow" />
            </Link>
            <Link href="/playground" className="mako-window mako-window--compact">
              <Icon name="playground" />
              <span>
                <strong>Playground</strong>
                <span>Test a model with a prompt</span>
              </span>
              <Icon name="arrow" />
            </Link>
            <Link href="/keys" className="mako-window mako-window--compact">
              <Icon name="keys" />
              <span>
                <strong>API access</strong>
                <span>Create and manage credentials</span>
              </span>
              <Icon name="arrow" />
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
