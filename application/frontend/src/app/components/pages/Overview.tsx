"use client";
import Link from "next/link";
import { type Model, type Usage, useResource } from "../data";
import { useWorkspace } from "../WorkspaceShell";
import Icon from "../Icon";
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
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">{connection.workspace_id}</span>
          <h1>Overview</h1>
          <p>{connection.workspace_name} · Model operations at a glance.</p>
        </div>
        <Link href="/models" className="button primary">
          <Icon name="plus" />
          Register model
        </Link>
      </div>
      {(models.error || usage.error) && (
        <p className="error" role="alert">
          {models.error || usage.error}
        </p>
      )}
      <section className="metrics" aria-label="Workspace metrics">
        <div>
          <span>Accessible models</span>
          <strong>{models.loading ? "—" : models.data.length}</strong>
        </div>
        <div>
          <span>Recent requests</span>
          <strong>{usage.loading ? "—" : usage.data.length}</strong>
        </div>
        <div>
          <span>Average latency</span>
          <strong>{average === null ? "—" : `${average} ms`}</strong>
        </div>
        <div>
          <span>Recorded errors</span>
          <strong>{usage.loading ? "—" : errors}</strong>
        </div>
      </section>
      <p className="table-caption">
        Request metrics cover the latest {usage.data.length} recorded requests,
        up to 50. Token totals are not recorded.
      </p>
      {!models.loading && !models.data.length && (
        <section className="empty onboarding-empty">
          <Icon name="models" size={28} />
          <h2>Register your first model</h2>
          <p>
            Choose a runtime, then upload a GGUF file or use the configured
            inference server.
          </p>
          <Link className="button primary" href="/models">
            Open model catalog
          </Link>
        </section>
      )}
      <div className="overview-columns">
        <section>
          <div className="section-heading">
            <h2>Recent requests</h2>
            <Link href="/usage">View usage →</Link>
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
                      <code>{row.model_id}</code>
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
                    <td>{row.latency_ms} ms</td>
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
        <section className="quick-actions">
          <h2>Workspace tools</h2>
          <Link href="/models">
            <Icon name="models" />
            <div>
              <strong>Model catalog</strong>
              <span>Manage runtimes and artifacts</span>
            </div>
            <Icon name="arrow" />
          </Link>
          <Link href="/playground">
            <Icon name="playground" />
            <div>
              <strong>Playground</strong>
              <span>Test a model with a prompt</span>
            </div>
            <Icon name="arrow" />
          </Link>
          <Link href="/keys">
            <Icon name="keys" />
            <div>
              <strong>API access</strong>
              <span>Create and manage credentials</span>
            </div>
            <Icon name="arrow" />
          </Link>
        </section>
      </div>
    </>
  );
}
