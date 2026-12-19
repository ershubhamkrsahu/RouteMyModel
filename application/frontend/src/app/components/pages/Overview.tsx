"use client";

import Link from "next/link";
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
  const routes = models.data.filter((model) => model.status === "active").slice(0, 3);

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">{connection.workspace_id}</span>
          <h1>Overview</h1>
          <p>{connection.workspace_name} · Model operations at a glance.</p>
        </div>
        <div className="actions">
          <Link href="/models" className="btn--primary">
            <Icon name="plus" />
            Register model
          </Link>
        </div>
      </div>

      {(models.error || usage.error) && (
        <p className="error" role="alert">
          {models.error || usage.error}
        </p>
      )}

      <section className="metrics" aria-label="Workspace metrics">
        <div className="metric">
          <span className="value numeric">
            {models.loading ? "—" : models.data.length}
          </span>
          <span className="label">Accessible models</span>
          <span className="scope">catalog</span>
        </div>
        <div className="metric">
          <span className="value numeric">
            {usage.loading ? "—" : usage.data.length}
            <span className="unit"> req</span>
          </span>
          <span className="label">Recent requests</span>
          <span className="scope">latest 50</span>
        </div>
        <div className="metric">
          <span className="value numeric">
            {average === null ? "—" : average}
            {average !== null && <span className="unit"> ms</span>}
          </span>
          <span className="label">Average latency</span>
          <span className="scope">recorded requests</span>
        </div>
        <div className="metric">
          <span className="value numeric">
            {usage.loading ? "—" : errors}
          </span>
          <span className="label">Recorded errors</span>
          <span className="scope">status ≥ 400</span>
        </div>
      </section>
      <p className="table-caption">
        Request metrics cover the latest {usage.data.length} recorded requests,
        up to 50. Token totals are not recorded.
      </p>

      {!models.loading && !models.data.length && (
        <section className="empty">
          <Icon name="models" size={28} />
          <strong>Register your first model</strong>
          <p>
            Choose a runtime, then upload a GGUF file or use the configured
            inference server.
          </p>
          <Link className="btn--primary" href="/models">
            Open model catalog
          </Link>
        </section>
      )}

      <div className="overview-columns">
        <section>
          <div className="subhead">
            <h2>Recent requests</h2>
            <Link className="text-button" href="/usage">
              View usage →
            </Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>Result</th>
                  <th>Latency</th>
                </tr>
              </thead>
              <tbody>
                {usage.data.slice(0, 8).map((row) => (
                  <tr key={row.id}>
                    <td>
                      <code title={row.model_id}>{row.model_id}</code>
                    </td>
                    <td>
                      <span
                        className={
                          row.status_code < 400 ? "success" : "error-text"
                        }
                      >
                        {row.status_code < 400
                          ? "Completed"
                          : `Error ${row.status_code}`}
                      </span>
                    </td>
                    <td className="numeric">{row.latency_ms} ms</td>
                  </tr>
                ))}
                {!usage.data.length && (
                  <tr>
                    <td colSpan={3} className="empty">
                      No requests recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside>
          <div className="subhead">
            <h2>Routing path</h2>
            <Link className="text-button" href="/models">
              Catalog →
            </Link>
          </div>
          <div className="route-diagram">
            <svg viewBox="0 0 300 120" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M20 70 C90 20, 210 120, 280 55"
                fill="none"
                stroke="var(--rule)"
                strokeWidth="2"
                strokeDasharray="5 6"
              />
            </svg>
            {routes.length ? (
              routes.map((model, index) => (
                <div className="route-node" key={model.id}>
                  <ModelArtwork seed={model.id} mini className="mini-art" />
                  <span className="truncate" title={model.id}>
                    {model.id}
                  </span>
                  <span className="route-dot" style={{ left: `${28 + index * 22}%` }} />
                </div>
              ))
            ) : (
              <div className="route-node">
                <Icon name="models" size={24} />
                <span>No active models</span>
              </div>
            )}
          </div>

          <div className="quick-actions">
            <h2 className="section-title">Workspace tools</h2>
            <Link href="/models">
              <Icon name="models" />
              <span>
                <strong>Model catalog</strong>
                <span>Manage runtimes and artifacts</span>
              </span>
              <Icon name="arrow" />
            </Link>
            <Link href="/playground">
              <Icon name="playground" />
              <span>
                <strong>Playground</strong>
                <span>Test a model with a prompt</span>
              </span>
              <Icon name="arrow" />
            </Link>
            <Link href="/keys">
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
