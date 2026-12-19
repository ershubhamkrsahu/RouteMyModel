"use client";

import Link from "next/link";
import { Badge, Switch, Window } from "@bruceblay/materia-ui";
import { MAKO_THEMES, useWorkspace } from "../WorkspaceShell";
import { useResource, bytes } from "../data";

export default function Settings() {
  const {
    connection,
    makoTheme,
    setMakoTheme,
    soundEnabled,
    setSoundEnabled,
    notify,
  } = useWorkspace();
  const workspace = useResource<{ max_artifact_bytes: number }>("/workspace", {
    max_artifact_bytes: 0,
  });

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">CONFIGURATION</span>
          <h1>Settings</h1>
          <p>Workspace configuration, window color, and audio.</p>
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
          <Window id="workspace" className="settings-section">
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
          </Window>

          <Window id="appearance" className="settings-section">
            <div className="subhead">
              <h2>Window Color & Sound</h2>
            </div>
            <p className="muted">
              Choose one of the 6 classic FF7 window color gradients. Your
              preference is stored on this device.
            </p>
            <div
              className="theme-swatches"
              role="group"
              aria-label="Window color theme"
            >
              {MAKO_THEMES.map((preset) => {
                const active = makoTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    className="mako-window mako-window--compact theme-swatch"
                    style={
                      {
                        "--mako-win-tl": preset.corners[0],
                        "--mako-win-tr": preset.corners[1],
                        "--mako-win-bl": preset.corners[2],
                        "--mako-win-br": preset.corners[3],
                      } as React.CSSProperties
                    }
                    onClick={() => {
                      setMakoTheme(preset.id);
                      notify("Window Color", preset.label);
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        width: "100%",
                      }}
                    >
                      <span>{preset.label}</span>
                      {active && <Badge variant="yellow">Active</Badge>}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="settings-row" style={{ marginTop: 18 }}>
              <div>
                <div className="label">Menu sound effects</div>
                <div className="detail">
                  Classic Web Audio cursor and confirm chimes
                </div>
              </div>
              <div className="value">
                <Switch
                  aria-label="Menu sound effects"
                  checked={soundEnabled}
                  offLabel="Muted"
                  onLabel="On"
                  onCheckedChange={setSoundEnabled}
                />
              </div>
            </div>
          </Window>

          <Window id="security" className="settings-section">
            <div className="subhead">
              <h2>Security and API access</h2>
            </div>
            <p className="muted" style={{ marginBottom: 14 }}>
              Connections use a server-managed session tied to the originating
              key. Revoking or expiring that key also disables the connection.
            </p>
            <Link className="mako-button mako-button--sm" href="/keys">
              Manage API keys
            </Link>
          </Window>

          <Window id="storage" className="settings-section">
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
              <div className="value">
                SHA-256 integrity verification before inference
              </div>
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
            <div style={{ marginTop: 12 }}>
              <Link className="text-button" href="/models">
                Manage model artifacts →
              </Link>
            </div>
          </Window>
        </div>
      </div>
    </>
  );
}
