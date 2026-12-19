"use client";
import Link from "next/link";
import { type Model, type Usage, useResource } from "../data";
import { useWorkspace } from "../WorkspaceShell";
import Icon from "../Icon";
import { useEffect, useState } from "react";
function Odometer({ value }: { value: string | number }) {
  const text = String(value);
  return <span className="odometer" key={text}>{text.split("").map((c, i) => /\d/.test(c) ? <span className="odo-digit" style={{animationDelay:`${i*18}ms`}} key={`${i}-${c}`}>{c}</span> : <span key={i}>{c}</span>)}</span>;
}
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
  const [mounted, setMounted] = useState(false);
  useEffect(() => { const t = setTimeout(() => setMounted(true), 0); return () => clearTimeout(t); }, []);
  return (
    <>
      <div className={`page-title ${mounted ? "reveal" : ""}`}>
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
      <section className={`metrics ${mounted ? "reveal" : ""}`} aria-label="Workspace metrics" style={{animationDelay:"40ms"}}>
        <div>
          <span>Accessible models</span>
          <strong>{models.loading ? "—" : <Odometer value={models.data.length} />}</strong>
        </div>
        <div>
          <span>Recent requests</span>
          <strong>{usage.loading ? "—" : <Odometer value={usage.data.length} />}</strong>
        </div>
        <div>
          <span>Average latency</span>
          <strong>{average === null ? "—" : <><Odometer value={average} /> ms</>}</strong>
        </div>
        <div>
          <span>Recorded errors</span>
          <strong>{usage.loading ? "—" : <Odometer value={errors} />}</strong>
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
      <div className={`overview-columns ${mounted ? "reveal" : ""}`} style={{animationDelay:"80ms"}}>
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
