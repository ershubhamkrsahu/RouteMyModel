"use client";

import { useWorkspace } from "../WorkspaceShell";
import { useResource, bytes } from "../data";
import Link from "next/link";
import Icon from "../Icon";

export default function Settings() {
  const { connection, theme, setTheme } = useWorkspace();
  const workspace = useResource<{ max_artifact_bytes: number }>("/workspace", {
    max_artifact_bytes: 0,
  });

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">CONFIGURATION</span>
          <h1>Settings</h1>
          <p>Workspace configuration and appearance.</p>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="section-index" aria-label="Settings sections">
          <a href="#workspace">Workspace</a>
          <a href="#appearance">Appearance</a>
          <a href="#security">Security</a>
          <a href="#storage">Storage</a>
        </nav>

        <div>
          <section id="workspace" className="settings-section">
            <div className="subhead">
              <h2>Workspace</h2>
            </div>
            {[
              ["Name", connection.workspace_name],
              ["Identifier", connection.workspace_id],
              ["Access", connection.access],
              ["Connection", connection.name],
            ].map(([label, value]) => (
              <div className="settings-row" key={label}>
                <div>
                  <div className="label">{label}</div>
                </div>
                <div className="value mono">{value}</div>
              </div>
            ))}
          </section>

          <section id="appearance" className="settings-section">
            <div className="subhead">
              <h2>Appearance</h2>
            </div>
            <p className="muted">
              Switch between the warm light catalog and the low-glare dark
              catalog. Your preference is stored on this device.
            </p>
            <div className="theme-segment" data-theme={theme} role="group" aria-label="Color theme">
              <button
                type="button"
                aria-pressed={theme === "light"}
                onClick={(event) => window.dispatchEvent(new CustomEvent("rmm-theme", { detail: { theme: "light", x: event.clientX, y: event.clientY } }))}
              >
                <Icon name="theme" size={16} />
                <span>Light</span>
              </button>
              <button
                type="button"
                aria-pressed={theme === "dark"}
                onClick={(event) => window.dispatchEvent(new CustomEvent("rmm-theme", { detail: { theme: "dark", x: event.clientX, y: event.clientY } }))}
              >
                <Icon name="theme" size={16} />
                <span>Dark</span>
              </button>
            </div>
          </section>

          <section id="security" className="settings-section">
            <div className="subhead">
              <h2>Security and API access</h2>
            </div>
            <p className="muted">
              Connections use a server-managed session tied to the originating
              key. Revoking or expiring that key also disables the connection.
            </p>
            <Link className="btn--sm" href="/keys">
              Manage API keys
            </Link>
          </section>

          <section id="storage" className="settings-section">
            <div className="subhead">
              <h2>Storage</h2>
            </div>
            <div className="settings-row">
              <div>
                <div className="label">Upload limit</div>
                <div className="detail">Maximum size for one artifact</div>
              </div>
              <div className="value">
                {workspace.data.max_artifact_bytes
                  ? bytes(workspace.data.max_artifact_bytes)
                  : "Unavailable"}
              </div>
            </div>
            <div className="settings-row">
              <div>
                <div className="label">Validation</div>
              </div>
              <div className="value">SHA-256 integrity verification before inference</div>
            </div>
            <div className="settings-row">
              <div>
                <div className="label">Model deletion</div>
              </div>
              <div className="value">
                Permanent cleanup of owned files, with retries if storage is
                unavailable
              </div>
            </div>
            <Link className="text-button" href="/models">
              Manage model artifacts →
            </Link>
          </section>
        </div>
      </div>
    </>
  );
}
