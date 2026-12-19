"use client";

import { useEffect, useState } from "react";
import { responseData, useWorkspace } from "../WorkspaceShell";
import { type ApiKey, useResource, date } from "../data";
import Drawer from "../Drawer";
import ConfirmDelete from "../ConfirmDelete";
import Icon from "../Icon";
import Select from "../Select";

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

  function stateClass(value: string) {
    if (value === "Active") return "active";
    if (value === "Expiring soon") return "pending";
    return "failed";
  }

  const visible = keys.data.filter((key) =>
    key.name.toLowerCase().includes(search.toLowerCase()),
  );
  const active = keys.data.filter(
    (key) => state(key) === "Active" || state(key) === "Expiring soon",
  ).length;

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">CREDENTIALS</span>
          <h1>API keys</h1>
          <p>
            Keys are scoped to this workspace. Secret keys are shown only once.
          </p>
        </div>
        <div className="actions">
          <button className="btn--primary" onClick={() => setCreate(true)}>
            <Icon name="plus" />
            Create API key
          </button>
        </div>
      </div>

      {(error || keys.error) && (
        <div className="notice error" role="alert">
          <span>{error || keys.error}</span>
        </div>
      )}

      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            placeholder="Search keys…"
            aria-label="Search keys"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <span className="result-count">{active} active keys</span>
      </div>

      <p className="keys-note">
        Every key has workspace-wide access to models, artifacts, inference and
        key management. There are no per-user roles in this build.
      </p>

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
              visible.map((key) => (
                <tr key={key.id}>
                  <td>
                    <strong>{key.name}</strong>
                    <span className="cell-detail">Workspace administrator</span>
                  </td>
                  <td className="hide-small masked">
                    {key.suffix ? `rmm_••••${key.suffix}` : key.id}
                  </td>
                  <td>
                    <span className={`status ${stateClass(state(key))}`}>
                      <i />
                      {state(key)}
                    </span>
                  </td>
                  <td className="hide-medium">{date(key.created_at)}</td>
                  <td className="hide-small">
                    {key.last_used_at ? date(key.last_used_at) : "Never"}
                  </td>
                  <td className="hide-medium">
                    {key.expires_at ? date(key.expires_at) : "No expiration"}
                  </td>
                  <td className="row-actions">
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
            {!keys.loading && !visible.length && (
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
            <label className="field">
              <span>Key name</span>
              <input
                name="name"
                required
                maxLength={80}
                autoFocus
                placeholder="Production inference"
              />
            </label>
            <label className="field">
              <span>Workspace</span>
              <input value={connection.workspace_name} readOnly />
            </label>
            <label className="field">
              <span>Expiration</span>
              <Select name="days" label="Expiration" defaultValue="30" options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "0", label: "No expiration" }]} />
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
            <code className="break-anywhere">{edit.id}</code>
            <form
              className="form-stack panel-section"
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
              <label className="field">
                <span>Key name</span>
                <input
                  name="name"
                  defaultValue={edit.name}
                  required
                  maxLength={80}
                />
              </label>
              <button className="btn--sm" disabled={busy}>
                Save changes
              </button>
            </form>
            <p className="help">
              Rotation creates a replacement key. Update your applications
              before revoking the old key.
            </p>
            <button
              className="btn--sm"
              disabled={
                busy || state(edit) === "Revoked" || state(edit) === "Expired"
              }
              onClick={() => rotate(edit)}
            >
              Create replacement key
            </button>
            <button
              className="btn--danger"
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
