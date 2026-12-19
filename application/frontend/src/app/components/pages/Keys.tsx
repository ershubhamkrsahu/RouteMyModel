"use client";
import { useEffect, useState } from "react";
import { responseData, useWorkspace } from "../WorkspaceShell";
import { type ApiKey, useResource, date } from "../data";
import Drawer from "../Drawer";
import ConfirmDelete from "../ConfirmDelete";
import Icon from "../Icon";

export default function Keys() {
  const { request, connection } = useWorkspace();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const keys = useResource<ApiKey[]>("/keys", []);
  const [create, setCreate] = useState(false);
  const [secret, setSecret] = useState("");
  const [revoke, setRevoke] = useState<ApiKey | null>(null);
  const [edit, setEdit] = useState<ApiKey | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  async function createKey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const days = Number(form.get("days"));
    setBusy(true);
    setError("");
    try {
      const result = await responseData<{ api_key: string }>(
        await request("/keys", {
          method: "POST",
          body: JSON.stringify({
            name: form.get("name"),
            expires_at: days
              ? new Date(Date.now() + days * 86400000).toISOString()
              : null,
          }),
        }),
      );
      setCreate(false);
      setSecret(result.api_key);
      setCopied(false);
      keys.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function rotate(key: ApiKey) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await responseData<{ api_key: string }>(
        await request(`/keys/${key.id}/rotate`, { method: "POST" }),
      );
      setEdit(null);
      setSecret(result.api_key);
      setCopied(false);
      keys.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function state(key: ApiKey) {
    return !key.is_active
      ? "Revoked"
      : key.expires_at && new Date(key.expires_at).getTime() <= now
        ? "Expired"
        : key.expires_at &&
            new Date(key.expires_at).getTime() - now < 7 * 86400000
          ? "Expiring soon"
          : "Active";
  }
  return (
    <>
      <div className="page-title">
        <div>
          <h1>API keys</h1>
          <p>
            Keys are scoped to this workspace. Secret keys are shown only once.
          </p>
        </div>
        <button className="primary" onClick={() => setCreate(true)}>
          <Icon name="plus" />
          Create API key
        </button>
      </div>
      {(error || keys.error) && (
        <p role="alert" className="error">
          {error || keys.error}
        </p>
      )}
      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            placeholder="Search keys…"
            aria-label="Search keys"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <span className="muted">
          {
            keys.data.filter(
              (k) => state(k) === "Active" || state(k) === "Expiring soon",
            ).length
          }{" "}
          active keys
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th className="hide-small">Identifier</th>
              <th>Status</th>
              <th className="hide-medium">Created</th>
              <th className="hide-small">Last used</th>
              <th className="hide-medium">Expires</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.loading ? (
              <tr>
                <td colSpan={7}>
                  <div className="skeleton" />
                </td>
              </tr>
            ) : (
              keys.data
                .filter((key) =>
                  key.name.toLowerCase().includes(search.toLowerCase()),
                )
                .map((key) => (
                  <tr key={key.id}>
                    <td>
                      <strong>{key.name}</strong>
                      <span className="cell-detail">
                        Workspace administrator
                      </span>
                    </td>
                    <td className="hide-small">
                      <code>
                        {key.suffix ? `rmm_••••${key.suffix}` : key.id}
                      </code>
                    </td>
                    <td>
                      <span
                        className={
                          state(key) === "Active" ? "success" : "muted"
                        }
                      >
                        {state(key)}
                      </span>
                    </td>
                    <td className="hide-medium">{date(key.created_at)}</td>
                    <td className="hide-small">{date(key.last_used_at)}</td>
                    <td className="hide-medium">
                      {key.expires_at ? date(key.expires_at) : "No expiration"}
                    </td>
                    <td>
                      <button
                        className="icon-button"
                        aria-label={`Manage ${key.name}`}
                        onClick={() => setEdit(key)}
                      >
                        <Icon name="more" />
                      </button>
                    </td>
                  </tr>
                ))
            )}
            {!keys.loading && !keys.data.length && (
              <tr>
                <td colSpan={7} className="empty">
                  No API keys found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {create && (
        <Drawer title="Create API key" onClose={() => setCreate(false)}>
          <form className="form-stack" onSubmit={createKey}>
            <label>
              Key name
              <input
                name="name"
                required
                maxLength={80}
                autoFocus
                placeholder="Production inference"
              />
            </label>
            <label>
              Workspace
              <input value={connection.workspace_name} readOnly />
            </label>
            <label>
              Expiration
              <select name="days" defaultValue="30">
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="0">No expiration</option>
              </select>
            </label>
            <p className="help">
              This platform currently enforces workspace-wide access. Every key
              can manage models, artifacts and keys in its workspace.
            </p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Creating…" : "Create API key"}
            </button>
          </form>
        </Drawer>
      )}
      {secret && (
        <Drawer title="Save your secret key" onClose={() => setSecret("")}>
          <div className="form-stack">
            <p>
              This secret cannot be retrieved later. Store it in your
              application’s secret manager.
            </p>
            <code className="secret-value">{secret}</code>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(secret);
                  setCopied(true);
                } catch {
                  setError(
                    "Clipboard unavailable. Select and copy the key manually.",
                  );
                }
              }}
            >
              {copied && <Icon name="check" />}
              {copied ? "Copied" : "Copy secret key"}
            </button>
            <button className="primary" onClick={() => setSecret("")}>
              I have saved the key
            </button>
          </div>
        </Drawer>
      )}
      {edit && (
        <Drawer title="Manage API key" onClose={() => setEdit(null)}>
          <div className="form-stack">
            <code>{edit.id}</code>
            <form
              className="form-stack"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                setBusy(true);
                try {
                  await responseData(
                    await request(`/keys/${edit.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ name: form.get("name") }),
                    }),
                  );
                  keys.reload();
                  setEdit(null);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Key name
                <input
                  name="name"
                  defaultValue={edit.name}
                  required
                  maxLength={80}
                />
              </label>
              <button disabled={busy}>Save changes</button>
            </form>
            <p className="help">
              Rotation creates a replacement key. Update your applications
              before revoking the old key.
            </p>
            <button
              disabled={
                busy || state(edit) === "Revoked" || state(edit) === "Expired"
              }
              onClick={() => rotate(edit)}
            >
              Create replacement key
            </button>
            <button
              className="danger"
              disabled={!edit.is_active || edit.id === connection.key_id}
              onClick={() => {
                setRevoke(edit);
                setEdit(null);
              }}
            >
              Revoke key
            </button>
            {edit.id === connection.key_id && (
              <p className="help">
                This connection uses this key. Connect with another key before
                revoking it.
              </p>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
        </Drawer>
      )}
      {revoke && (
        <ConfirmDelete
          title={`Revoke ${revoke.name}?`}
          onClose={() => setRevoke(null)}
          action={async () => {
            await responseData(
              await request(`/keys/${revoke.id}`, { method: "DELETE" }),
            );
            keys.reload();
          }}
        >
          <p>
            Revoking this key immediately prevents applications using it from
            making new requests.
          </p>
        </ConfirmDelete>
      )}
    </>
  );
}
