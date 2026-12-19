"use client";

import { useEffect, useState } from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Input,
  Separator,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Window,
} from "@bruceblay/materia-ui";
import { responseData, useWorkspace } from "../WorkspaceShell";
import { type ApiKey, useResource, date } from "../data";
import Drawer from "../Drawer";
import ConfirmDelete from "../ConfirmDelete";
import Icon from "../Icon";
import Select from "../Select";

export default function Keys() {
  const { request, connection, notify } = useWorkspace();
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
      notify("API key created");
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
      notify("Replacement key created");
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

  function stateVariant(value: string): "cyan" | "yellow" | "destructive" {
    if (value === "Active") return "cyan";
    if (value === "Expiring soon") return "yellow";
    return "destructive";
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
          <Button type="button" onClick={() => setCreate(true)}>
            <Icon name="plus" />
            Create API key
          </Button>
        </div>
      </div>

      {(error || keys.error) && (
        <Alert variant="destructive" style={{ marginBottom: 18 }}>
          <AlertDescription>{error || keys.error}</AlertDescription>
        </Alert>
      )}

      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" size={16} />
          <Input
            placeholder="Search keys…"
            aria-label="Search keys"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <span className="result-count" style={{ margin: 0 }}>
          {active} active keys
        </span>
      </div>

      <p className="keys-note">
        Every key has workspace-wide access to models, artifacts, inference and
        key management. There are no per-user roles in this build.
      </p>

      <Window flush className="table-wrap">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hide-small">Identifier</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hide-medium">Created</TableHead>
              <TableHead className="hide-small">Last used</TableHead>
              <TableHead className="hide-medium">Expires</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.loading ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Skeleton height={160} aria-label="Loading API keys" />
                </TableCell>
              </TableRow>
            ) : (
              visible.map((key) => {
                const status = state(key);
                return (
                  <TableRow key={key.id}>
                    <TableCell>
                      <strong>{key.name}</strong>
                      <span className="cell-detail">
                        Workspace administrator
                      </span>
                    </TableCell>
                    <TableCell className="hide-small masked">
                      {key.suffix ? `rmm_••••${key.suffix}` : key.id}
                    </TableCell>
                    <TableCell>
                      <Badge variant={stateVariant(status)}>{status}</Badge>
                    </TableCell>
                    <TableCell className="hide-medium">
                      {date(key.created_at)}
                    </TableCell>
                    <TableCell className="hide-small">
                      {key.last_used_at ? date(key.last_used_at) : "Never"}
                    </TableCell>
                    <TableCell className="hide-medium">
                      {key.expires_at ? date(key.expires_at) : "No expiration"}
                    </TableCell>
                    <TableCell className="row-actions">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="icon-button"
                        aria-label={`Manage ${key.name}`}
                        onClick={() => setEdit(key)}
                      >
                        <Icon name="more" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
            {!keys.loading && !visible.length && (
              <TableRow>
                <TableCell colSpan={7} className="table-empty">
                  No API keys found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Window>

      {create && (
        <Drawer title="Create API key" onClose={() => setCreate(false)}>
          <form className="form-stack" onSubmit={createKey}>
            <label className="field">
              <span>Key name</span>
              <Input
                name="name"
                required
                maxLength={80}
                autoFocus
                placeholder="Production inference"
              />
            </label>
            <label className="field">
              <span>Workspace</span>
              <Input value={connection.workspace_name} readOnly />
            </label>
            <div className="field">
              <span>Expiration</span>
              <Select
                name="days"
                label="Expiration"
                defaultValue="30"
                options={[
                  { value: "7", label: "7 days" },
                  { value: "30", label: "30 days" },
                  { value: "90", label: "90 days" },
                  { value: "0", label: "No expiration" },
                ]}
              />
            </div>
            <p className="help">
              This platform currently enforces workspace-wide access. Every key
              can manage models, artifacts and keys in its workspace.
            </p>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create API key"}
            </Button>
          </form>
        </Drawer>
      )}

      {secret && (
        <Drawer title="Save your secret key" onClose={() => setSecret("")}>
          <div className="form-stack">
            <p className="muted">
              This secret cannot be retrieved later. Store it in your
              application’s secret manager.
            </p>
            <code className="secret-value">{secret}</code>
            <Button
              type="button"
              variant="ghost"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(secret);
                  setCopied(true);
                  notify("Secret key copied");
                } catch {
                  setError(
                    "Clipboard unavailable. Select and copy the key manually.",
                  );
                }
              }}
            >
              {copied && <Icon name="check" />}
              {copied ? "Copied" : "Copy secret key"}
            </Button>
            <Button type="button" onClick={() => setSecret("")}>
              I have saved the key
            </Button>
          </div>
        </Drawer>
      )}

      {edit && (
        <Drawer title="Manage API key" onClose={() => setEdit(null)}>
          <div className="form-stack">
            <code className="break-anywhere">{edit.id}</code>
            <Separator />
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
                  notify("API key updated");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label className="field">
                <span>Key name</span>
                <Input
                  name="name"
                  defaultValue={edit.name}
                  required
                  maxLength={80}
                />
              </label>
              <Button type="submit" size="sm" disabled={busy}>
                Save changes
              </Button>
            </form>
            <Separator />
            <p className="help">
              Rotation creates a replacement key. Update your applications
              before revoking the old key.
            </p>
            <Button
              type="button"
              size="sm"
              disabled={
                busy || state(edit) === "Revoked" || state(edit) === "Expired"
              }
              onClick={() => rotate(edit)}
            >
              Create replacement key
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={!edit.is_active || edit.id === connection.key_id}
              onClick={() => {
                setRevoke(edit);
                setEdit(null);
              }}
            >
              Revoke key
            </Button>
            {edit.id === connection.key_id && (
              <p className="help">
                This connection uses this key. Connect with another key before
                revoking it.
              </p>
            )}
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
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
            notify("API key revoked", revoke.name);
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
