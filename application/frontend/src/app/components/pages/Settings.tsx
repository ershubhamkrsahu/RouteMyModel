"use client";
import { useWorkspace } from "../WorkspaceShell";
import { useResource, bytes } from "../data";
import Link from "next/link";
export default function Settings() {
  const { connection } = useWorkspace();
  const workspace = useResource<{ max_artifact_bytes: number }>("/workspace", {
    max_artifact_bytes: 0,
  });
  return (
    <>
      <div className="page-title">
        <div>
          <h1>Settings</h1>
          <p>Workspace configuration and access.</p>
        </div>
      </div>
      <div className="settings-sections">
        <section>
          <h2>Workspace</h2>
          <dl>
            <dt>Name</dt>
            <dd>{connection.workspace_name}</dd>
            <dt>Identifier</dt>
            <dd>
              <code>{connection.workspace_id}</code>
            </dd>
            <dt>Access</dt>
            <dd>{connection.access}</dd>
            <dt>Connection</dt>
            <dd>{connection.name}</dd>
          </dl>
        </section>
        <section>
          <h2>Appearance</h2>
          <p className="muted">
            Use the theme button in the sidebar to switch between Light and Dark. Your
            preference is stored on this device.
          </p>
        </section>
        <section>
          <h2>Security and API access</h2>
          <p className="muted">
            Connections use a server-managed session tied to the originating
            key. Revoking or expiring that key also disables the connection.
          </p>
          <Link className="button" href="/keys">
            Manage API keys
          </Link>
        </section>
        <section>
          <h2>Storage</h2>
          <dl>
            <dt>Upload limit</dt>
            <dd>
              {workspace.data.max_artifact_bytes
                ? bytes(workspace.data.max_artifact_bytes)
                : "Unavailable"}
            </dd>
            <dt>Validation</dt>
            <dd>SHA-256 integrity verification before inference</dd>
            <dt>Model deletion</dt>
            <dd>
              Permanent cleanup of owned files, with retries if storage is
              unavailable
            </dd>
          </dl>
          <Link href="/models">Manage model artifacts →</Link>
        </section>
      </div>
    </>
  );
}
