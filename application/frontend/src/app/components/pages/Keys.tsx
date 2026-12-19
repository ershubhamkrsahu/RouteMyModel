"use client";

import { useEffect, useState } from "react";
import { Check, MoreHorizontal, Plus, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { responseData, useWorkspace } from "../WorkspaceShell";
import { type ApiKey, useResource, date } from "../data";
import Drawer from "../Drawer";
import ConfirmDelete from "../ConfirmDelete";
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

  function stateVariant(
    value: string,
  ): "secondary" | "outline" | "destructive" {
    if (value === "Active") return "secondary";
    if (value === "Expiring soon") return "outline";
    return "destructive";
  }

  const visible = keys.data.filter((key) =>
    key.name.toLowerCase().includes(search.toLowerCase()),
  );
  const active = keys.data.filter(
    (key) => state(key) === "Active" || state(key) === "Expiring soon",
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Credentials
          </p>
          <h1 className="text-3xl font-bold tracking-tight">API keys</h1>
          <p className="text-sm text-muted-foreground">
            Keys are scoped to this workspace. Secret keys are shown only once.
          </p>
        </div>
        <Button type="button" onClick={() => setCreate(true)}>
          <Plus className="size-4" />
          Create API key
        </Button>
      </div>

      {(error || keys.error) && (
        <Alert variant="destructive">
          <AlertDescription>{error || keys.error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search keys…"
            aria-label="Search keys"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <span className="text-xs font-mono text-muted-foreground">
          {active} active keys
        </span>
      </div>

      <p className="max-w-3xl text-xs text-muted-foreground">
        Every key has workspace-wide access to models, artifacts, inference and
        key management. There are no per-user roles in this build.
      </p>

      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Identifier</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Created</TableHead>
              <TableHead className="hidden sm:table-cell">Last used</TableHead>
              <TableHead className="hidden md:table-cell">Expires</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keys.loading ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Skeleton
                    className="h-36 w-full"
                    aria-label="Loading API keys"
                  />
                </TableCell>
              </TableRow>
            ) : (
              visible.map((key) => {
                const status = state(key);
                return (
                  <TableRow key={key.id}>
                    <TableCell>
                      <div className="font-medium">{key.name}</div>
                      <div className="text-xs text-muted-foreground">
                        Workspace administrator
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell font-mono text-xs text-muted-foreground">
                      {key.suffix ? `rmm_••••${key.suffix}` : key.id}
                    </TableCell>
                    <TableCell>
                      <Badge variant={stateVariant(status)}>{status}</Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground">
                      {date(key.created_at)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell text-muted-foreground">
                      {key.last_used_at ? date(key.last_used_at) : "Never"}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-muted-foreground">
                      {key.expires_at ? date(key.expires_at) : "No expiration"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Manage ${key.name}`}
                        onClick={() => setEdit(key)}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
            {!keys.loading && !visible.length && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-8 text-center text-muted-foreground"
                >
                  No API keys found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {create && (
        <Drawer title="Create API key" onClose={() => setCreate(false)}>
          <form className="space-y-4" onSubmit={createKey}>
            <div className="space-y-2">
              <Label htmlFor="create-key-name">Key name</Label>
              <Input
                id="create-key-name"
                name="name"
                required
                maxLength={80}
                autoFocus
                placeholder="Production inference"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="create-key-workspace">Workspace</Label>
              <Input
                id="create-key-workspace"
                value={connection.workspace_name}
                readOnly
              />
            </div>
            <div className="space-y-2">
              <Label>Expiration</Label>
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
            <p className="text-xs text-muted-foreground">
              This platform currently enforces workspace-wide access. Every key
              can manage models, artifacts and keys in its workspace.
            </p>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Creating…" : "Create API key"}
            </Button>
          </form>
        </Drawer>
      )}

      {secret && (
        <Drawer title="Save your secret key" onClose={() => setSecret("")}>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This secret cannot be retrieved later. Store it in your
              application’s secret manager.
            </p>
            <code className="block rounded-lg border bg-muted p-3 font-mono text-xs break-all">
              {secret}
            </code>
            <Button
              type="button"
              variant="outline"
              className="w-full"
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
              {copied && <Check className="size-4" />}
              {copied ? "Copied" : "Copy secret key"}
            </Button>
            <Button
              type="button"
              className="w-full"
              onClick={() => setSecret("")}
            >
              I have saved the key
            </Button>
          </div>
        </Drawer>
      )}

      {edit && (
        <Drawer title="Manage API key" onClose={() => setEdit(null)}>
          <div className="space-y-5">
            <code className="block font-mono text-xs text-muted-foreground break-all">
              {edit.id}
            </code>
            <Separator />
            <form
              className="space-y-3"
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
              <div className="space-y-2">
                <Label htmlFor="edit-key-name">Key name</Label>
                <Input
                  id="edit-key-name"
                  name="name"
                  defaultValue={edit.name}
                  required
                  maxLength={80}
                />
              </div>
              <Button type="submit" size="sm" disabled={busy}>
                Save changes
              </Button>
            </form>
            <Separator />
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Rotation creates a replacement key. Update your applications
                before revoking the old key.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={
                    busy ||
                    state(edit) === "Revoked" ||
                    state(edit) === "Expired"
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
              </div>
              {edit.id === connection.key_id && (
                <p className="text-xs text-muted-foreground">
                  This connection uses this key. Connect with another key before
                  revoking it.
                </p>
              )}
            </div>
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
    </div>
  );
}
