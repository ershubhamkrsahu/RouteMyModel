"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Box,
  Check,
  Globe,
  LayoutGrid,
  List,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import Select from "../Select";
import Drawer from "../Drawer";
import ConfirmDelete from "../ConfirmDelete";
import ModelArtwork from "../ModelArtwork";
import { API_BASE, responseData, useWorkspace } from "../WorkspaceShell";
import {
  type Model,
  type Artifact,
  useResource,
  bytes,
  middle,
  date,
} from "../data";

type View = "grid" | "list";
type FilterKey = "runtime" | "visibility" | "ownership" | "status" | "sort";

function runtimeLabel(provider: string) {
  if (provider === "gguf") return "GGUF";
  if (provider === "deterministic") return "Deterministic";
  return "OpenAI compatible";
}

function statusLabel(status: string) {
  if (status === "active") return "Registered";
  if (status === "deleting") return "Deleting";
  return "Cleanup pending";
}

function statusVariant(
  status: string,
): "secondary" | "outline" | "destructive" {
  if (status === "active") return "secondary";
  if (status === "deleting") return "destructive";
  return "outline";
}

export default function Models() {
  const { connection, request, refresh, notify } = useWorkspace();
  const models = useResource<Model[]>("/models", []);
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [runtime, setRuntime] = useState("");
  const [visibility, setVisibility] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [ownership, setOwnership] = useState("");
  const [sort, setSort] = useState("id");
  const [view, setView] = useState<View>("grid");
  const [filterOpen, setFilterOpen] = useState(false);
  const [register, setRegister] = useState(false);
  const [regVisibility, setRegVisibility] = useState("private");
  const [deleting, setDeleting] = useState<Model | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);

  const visible = models.data
    .filter(
      (model) =>
        model.id.toLowerCase().includes(search.toLowerCase()) &&
        (!runtime || model.provider === runtime) &&
        (!visibility || model.is_public === (visibility === "public")) &&
        (!ownership || model.owner_workspace_id === connection.workspace_id) &&
        (!statusFilter ||
          (statusFilter === "active"
            ? model.status === "active"
            : model.status !== "active")),
    )
    .sort((a, b) =>
      sort === "id"
        ? a.id.localeCompare(b.id)
        : b.created_at.localeCompare(a.created_at),
    );

  const selected =
    visible.find((model) => model.id === selectedId) ?? visible[0];
  const owner = (model: Model) =>
    model.owner_workspace_id === connection.workspace_id;

  useEffect(() => {
    if (!models.data.some((model) => model.status !== "active")) return;
    const timer = setInterval(models.reload, 5000);
    return () => clearInterval(timer);
  }, [models.data, models.reload]);

  const filters: {
    key: FilterKey;
    label: string;
    value: string;
    clear: () => void;
  }[] = [
    {
      key: "runtime",
      label: runtimeLabel(runtime),
      value: runtime,
      clear: () => setRuntime(""),
    },
    {
      key: "visibility",
      label: visibility === "public" ? "Public" : "Private",
      value: visibility,
      clear: () => setVisibility(""),
    },
    {
      key: "ownership",
      label: "Owned by workspace",
      value: ownership,
      clear: () => setOwnership(""),
    },
    {
      key: "status",
      label: statusFilter === "active" ? "Registered" : "Cleanup pending",
      value: statusFilter,
      clear: () => setStatusFilter(""),
    },
    {
      key: "sort",
      label: sort === "id" ? "Identifier A–Z" : "Newest first",
      value: sort === "id" ? "" : "created",
      clear: () => setSort("id"),
    },
  ];

  const activeFilterCount = filters.filter((item) => item.value).length;

  function clearFilter(key: FilterKey) {
    filters.find((filter) => filter.key === key)?.clear();
  }

  async function registerModel(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const model = await responseData<Model>(
        await request("/models", {
          method: "POST",
          body: JSON.stringify({
            id: values.get("id"),
            provider: values.get("provider"),
            is_public: regVisibility === "public",
          }),
        }),
      );
      setSelectedId(model.id);
      setRegister(false);
      setDirty(false);
      setRegVisibility("private");
      models.reload();
      notify(
        "Model registered",
        "Select a file to upload for GGUF inference.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function update(model: Model, payload: object) {
    setBusy(true);
    setError("");
    try {
      await responseData(
        await request(`/models/${encodeURIComponent(model.id)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        }),
      );
      models.reload();
      notify("Model updated", model.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyId(model: Model) {
    try {
      await navigator.clipboard.writeText(model.id);
      notify("Model ID copied", model.id);
    } catch {
      setError("Clipboard unavailable. Select and copy the model ID.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Catalog
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Models</h1>
          <p className="text-sm text-muted-foreground">
            Registered models, runtimes and validated artifacts.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setError("");
            setRegister(true);
          }}
        >
          <Plus className="size-4" />
          Register model
        </Button>
      </div>

      {(error || models.error) && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-4">
            <span>{error || models.error}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={models.reload}
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-48">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-8"
                aria-label="Search model identifiers"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search models…"
              />
            </div>

            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger
                render={<Button type="button" variant="outline" size="sm" />}
              >
                Filters {activeFilterCount ? `(${activeFilterCount})` : ""}
              </PopoverTrigger>
              <PopoverContent className="w-72 space-y-3" align="end">
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Runtime
                  </Label>
                  <Select
                    label="Filter runtime"
                    value={runtime}
                    onChange={setRuntime}
                    options={[
                      { value: "", label: "All runtimes" },
                      { value: "gguf", label: "GGUF" },
                      { value: "deterministic", label: "Deterministic" },
                      { value: "local_openai", label: "OpenAI compatible" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Visibility
                  </Label>
                  <Select
                    label="Filter visibility"
                    value={visibility}
                    onChange={setVisibility}
                    options={[
                      { value: "", label: "All visibility" },
                      { value: "private", label: "Private" },
                      { value: "public", label: "Public" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Ownership
                  </Label>
                  <Select
                    label="Filter ownership"
                    value={ownership}
                    onChange={setOwnership}
                    options={[
                      { value: "", label: "All accessible" },
                      { value: "owned", label: "Owned by workspace" },
                    ]}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">
                    Status
                  </Label>
                  <Select
                    label="Filter status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={[
                      { value: "", label: "All statuses" },
                      { value: "active", label: "Registered" },
                      { value: "pending", label: "Cleanup pending" },
                    ]}
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="w-full"
                  onClick={() => setFilterOpen(false)}
                >
                  Done
                </Button>
              </PopoverContent>
            </Popover>

            <div className="w-40">
              <Select
                label="Sort models"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "id", label: "Identifier A–Z" },
                  { value: "created", label: "Newest first" },
                ]}
              />
            </div>

            <div
              className="inline-flex rounded-lg border p-0.5"
              role="group"
              aria-label="Catalog view"
            >
              <Button
                type="button"
                size="icon-sm"
                variant={view === "grid" ? "secondary" : "ghost"}
                aria-label="Grid view"
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
              >
                <LayoutGrid className="size-4" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant={view === "list" ? "secondary" : "ghost"}
                aria-label="List view"
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <List className="size-4" />
              </Button>
            </div>
          </div>

          {(search || activeFilterCount > 0) && (
            <div className="flex flex-wrap gap-2">
              {search && (
                <Badge variant="secondary" className="gap-1.5 pr-1">
                  “{search}”
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="rounded-full p-0.5 hover:bg-muted"
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              )}
              {filters
                .filter((filter) => filter.value)
                .map((filter) => (
                  <Badge
                    variant="secondary"
                    key={filter.key}
                    className="gap-1.5 pr-1"
                  >
                    {filter.label}
                    <button
                      type="button"
                      aria-label={`Clear ${filter.key} filter`}
                      onClick={() => clearFilter(filter.key)}
                      className="rounded-full p-0.5 hover:bg-muted"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
            </div>
          )}

          <p className="text-xs font-mono text-muted-foreground">
            {visible.length} of {models.data.length} accessible models
          </p>

          {models.loading ? (
            <Skeleton className="h-64 w-full rounded-xl" aria-label="Loading models" />
          ) : !visible.length ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                <Box className="size-8 text-muted-foreground" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {models.data.length
                      ? "No models match these filters."
                      : models.error
                        ? "Models could not be loaded."
                        : "No models registered."}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {models.data.length
                      ? "Clear a filter or search term to see more models."
                      : "Register a model to start routing inference."}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : view === "grid" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {visible.map((model, index) => {
                const isSelected = selected?.id === model.id;
                return (
                  <button
                    type="button"
                    key={model.id}
                    onClick={() => setSelectedId(model.id)}
                    aria-pressed={isSelected}
                    title={`Inspect ${model.id}`}
                    className={`group flex h-64 flex-col overflow-hidden rounded-xl border bg-card text-left transition-all hover:shadow-md ${
                      isSelected ? "ring-2 ring-primary border-primary" : ""
                    }`}
                  >
                    <div className="relative flex-1 w-full overflow-hidden">
                      <ModelArtwork
                        workspaceId={connection.workspace_id}
                        modelId={model.id}
                      />
                      <span className="absolute top-3 left-3 font-mono text-xs text-muted-foreground">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {isSelected && (
                        <Badge className="absolute top-3 right-3">
                          Selected
                        </Badge>
                      )}
                      <Badge
                        variant={statusVariant(model.status)}
                        className="absolute bottom-2.5 left-3"
                      >
                        {statusLabel(model.status)}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t bg-card px-4 py-3 w-full">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-sm">
                          {model.id}
                        </div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">
                          {runtimeLabel(model.provider)} ·{" "}
                          {date(model.created_at)}
                        </div>
                      </div>
                      <Badge variant="outline" className="shrink-0 gap-1">
                        {model.is_public ? (
                          <Globe className="size-3" />
                        ) : (
                          <Lock className="size-3" />
                        )}
                        {model.is_public ? "Public" : "Private"}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((model) => {
                const isSelected = selected?.id === model.id;
                return (
                  <button
                    type="button"
                    key={model.id}
                    onClick={() => setSelectedId(model.id)}
                    aria-pressed={isSelected}
                    className={`flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-accent/50 ${
                      isSelected ? "ring-2 ring-primary border-primary" : ""
                    }`}
                  >
                    <ModelArtwork
                      workspaceId={connection.workspace_id}
                      modelId={model.id}
                      mini
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {model.id}
                      </div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        Owned by {model.owner_workspace_id}
                      </div>
                    </div>
                    <span className="hidden sm:inline text-xs text-muted-foreground">
                      {runtimeLabel(model.provider)}
                    </span>
                    <Badge variant="outline" className="hidden sm:inline-flex gap-1">
                      {model.is_public ? (
                        <Globe className="size-3" />
                      ) : (
                        <Lock className="size-3" />
                      )}
                      {model.is_public ? "Public" : "Private"}
                    </Badge>
                    <Badge variant={statusVariant(model.status)}>
                      {statusLabel(model.status)}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside
          className="lg:sticky lg:top-20 lg:self-start"
          aria-label="Model inspector"
        >
          {!selected ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <Box className="size-7 text-muted-foreground" />
                <p className="font-semibold">No model selected</p>
                <p className="text-sm text-muted-foreground">
                  Choose a model from the catalog to inspect its details.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card key={selected.id}>
              <CardHeader className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Inspector
                    </p>
                    <CardTitle className="mt-1 text-xl break-all">
                      {selected.id}
                    </CardTitle>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void copyId(selected)}
                    aria-label="Copy model ID"
                  >
                    <Check className="size-3.5" />
                    Copy ID
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link
                    className={buttonVariants({ size: "sm" })}
                    href={`/playground?model=${encodeURIComponent(selected.id)}`}
                  >
                    Open in Playground
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                  {owner(selected) && selected.status === "active" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void update(selected, {
                          is_public: !selected.is_public,
                        })
                      }
                    >
                      {selected.is_public ? (
                        <Lock className="size-3.5" />
                      ) : (
                        <Globe className="size-3.5" />
                      )}
                      Make {selected.is_public ? "private" : "public"}
                    </Button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                {selected.status !== "active" && (
                  <Alert>
                    <AlertDescription>
                      {selected.cleanup_error ??
                        "This model is unavailable while its artifacts are removed."}
                    </AlertDescription>
                  </Alert>
                )}

                <dl className="divide-y text-sm">
                  <div className="flex justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Runtime</dt>
                    <dd>{runtimeLabel(selected.provider)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Visibility</dt>
                    <dd>{selected.is_public ? "Public" : "Private"}</dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Status</dt>
                    <dd>
                      <Badge variant={statusVariant(selected.status)}>
                        {statusLabel(selected.status)}
                      </Badge>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Owner</dt>
                    <dd className="font-mono text-xs break-all text-right">
                      {selected.owner_workspace_id}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5">
                    <dt className="text-muted-foreground">Created</dt>
                    <dd>{date(selected.created_at)}</dd>
                  </div>
                </dl>

                {owner(selected) && (
                  <div className="space-y-3">
                    {selected.status === "active" && (
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">
                          Runtime
                        </Label>
                        <Select
                          label="Runtime"
                          disabled={busy}
                          value={selected.provider}
                          onChange={(value) =>
                            void update(selected, { provider: value })
                          }
                          options={[
                            { value: "gguf", label: "GGUF" },
                            { value: "deterministic", label: "Deterministic" },
                            {
                              value: "local_openai",
                              label: "OpenAI compatible",
                            },
                          ]}
                        />
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {selected.status !== "active" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDeleting(selected)}
                        >
                          Retry cleanup
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => setDeleting(selected)}
                      >
                        Delete model
                      </Button>
                    </div>
                  </div>
                )}

                {selected.status === "active" && (
                  <>
                    <Separator />
                    <Artifacts key={selected.id} model={selected} />
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </aside>
      </div>

      {register && (
        <Drawer
          title="Register model"
          dirty={dirty}
          onClose={() => {
            setRegister(false);
            setDirty(false);
          }}
        >
          <form
            className="space-y-4"
            onSubmit={registerModel}
            onChange={() => setDirty(true)}
          >
            <div className="space-y-2">
              <Label htmlFor="register-model-id">Model identifier</Label>
              <Input
                id="register-model-id"
                name="id"
                required
                pattern="[A-Za-z0-9][A-Za-z0-9._-]*"
                maxLength={128}
                placeholder="my-model-v1"
                autoFocus
              />
              <p className="text-xs text-muted-foreground">
                Letters, numbers, dots, underscores and hyphens. Start with a
                letter or number.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Runtime</Label>
              <Select
                name="provider"
                label="Runtime"
                defaultValue="gguf"
                options={[
                  { value: "gguf", label: "GGUF · local llama.cpp" },
                  {
                    value: "deterministic",
                    label: "Deterministic · test runtime",
                  },
                  {
                    value: "local_openai",
                    label: "OpenAI compatible · configured server",
                  },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label>Visibility</Label>
              <RadioGroup
                value={regVisibility}
                onValueChange={(val) => {
                  setRegVisibility(val);
                  setDirty(true);
                }}
              >
                <label className="flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer">
                  <RadioGroupItem value="private" className="mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium">Private</div>
                    <div className="text-xs text-muted-foreground">
                      Only this workspace can use the model.
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer">
                  <RadioGroupItem value="public" className="mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium">Public</div>
                    <div className="text-xs text-muted-foreground">
                      Other authenticated workspaces can discover and use the
                      model.
                    </div>
                  </div>
                </label>
              </RadioGroup>
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Registering…" : "Register model"}
            </Button>
          </form>
        </Drawer>
      )}

      {deleting && (
        <ConfirmDelete
          title={`Delete ${deleting.id}?`}
          onClose={() => setDeleting(null)}
          action={async () => {
            const response = await request(
              `/models/${encodeURIComponent(deleting.id)}`,
              { method: "DELETE" },
            );
            await responseData(response);
            notify(
              response.status === 204 ? "Model deleted" : "Cleanup pending",
              response.status === 204
                ? "Model and associated artifacts deleted."
                : "Model unavailable. File cleanup is pending; retry when storage recovers.",
            );
            models.reload();
            refresh();
          }}
        >
          <DeletionInventory model={deleting} />
          <p>
            This will permanently delete the model and all its associated
            artifacts. Applications using it will no longer be able to run
            inference.
          </p>
        </ConfirmDelete>
      )}
    </div>
  );
}

function Artifacts({ model }: { model: Model }) {
  const { request, connection, notify } = useWorkspace();
  const resource = useResource<Artifact[]>(
    `/models/${encodeURIComponent(model.id)}/artifacts`,
    [],
  );
  const workspace = useResource<{ max_artifact_bytes: number }>("/workspace", {
    max_artifact_bytes: 0,
  });
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [deleting, setDeleting] = useState<Artifact | null>(null);
  const xhr = useRef<XMLHttpRequest | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const owner = model.owner_workspace_id === connection.workspace_id;

  useEffect(() => () => xhr.current?.abort(), []);
  useEffect(() => {
    if (!resource.data.some((artifact) => artifact.status === "quarantine"))
      return;
    const timer = setInterval(resource.reload, 5000);
    return () => clearInterval(timer);
  }, [resource.data, resource.reload]);

  function upload() {
    if (!file || progress !== null) return;
    if (
      workspace.data.max_artifact_bytes &&
      file.size > workspace.data.max_artifact_bytes
    ) {
      setMessage(
        `File exceeds the ${bytes(workspace.data.max_artifact_bytes)} upload limit.`,
      );
      return;
    }
    const body = new FormData();
    body.append("file", file);
    const req = new XMLHttpRequest();
    xhr.current = req;
    req.open(
      "POST",
      `${API_BASE}/v1/models/${encodeURIComponent(model.id)}/artifacts`,
    );
    req.withCredentials = true;
    req.setRequestHeader("X-RMM-Connection", connection.id);
    req.setRequestHeader("X-RMM-CSRF", "1");
    req.upload.onprogress = (event) => {
      if (event.lengthComputable)
        setProgress(Math.round((event.loaded / event.total) * 100));
    };
    req.onload = () => {
      setProgress(null);
      if (req.status === 201) {
        setMessage("Uploaded. Validation is pending.");
        setFile(null);
        resource.reload();
        notify("Artifact uploaded", "Validation is pending.");
      } else {
        try {
          const parsed = JSON.parse(req.responseText);
          setMessage(
            typeof parsed.detail === "string"
              ? parsed.detail
              : "Upload failed. Try again.",
          );
        } catch {
          setMessage("Upload failed. Storage may be unavailable.");
        }
      }
    };
    req.onerror = () => {
      setProgress(null);
      setMessage("Upload failed. Server unreachable.");
    };
    req.onabort = () => {
      setProgress(null);
      setMessage(
        "Upload cancelled locally. Refresh artifacts to check whether the server received the file.",
      );
      resource.reload();
    };
    setProgress(0);
    setMessage("");
    req.send(body);
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">Model artifacts</span>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-muted-foreground">
            {resource.data.length} ·{" "}
            {bytes(
              resource.data.reduce((sum, item) => sum + item.size_bytes, 0),
            )}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={resource.reload}
            aria-label="Refresh artifacts"
            title="Refresh artifacts"
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </div>

      {model.provider === "gguf" && owner && (
        <div className="space-y-2">
          <div
            className={`flex items-center justify-between gap-3 rounded-lg border border-dashed p-3 text-sm transition-colors ${
              dragOver
                ? "border-primary bg-accent"
                : "border-border bg-muted/30"
            }`}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              if (progress === null) setFile(event.dataTransfer.files[0] ?? null);
            }}
          >
            <Upload className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">
                {file ? middle(file.name) : "Drop a GGUF file"}
              </div>
              <div className="text-xs text-muted-foreground">
                {file
                  ? `${bytes(file.size)} · ${model.id}`
                  : workspace.data.max_artifact_bytes
                    ? `Up to ${bytes(workspace.data.max_artifact_bytes)}`
                    : "Validation runs after upload"}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => input.current?.click()}
              disabled={progress !== null}
            >
              Browse
            </Button>
            <input
              ref={input}
              className="sr-only"
              aria-label="Model file"
              type="file"
              accept=".gguf"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </div>
          {file && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={upload}
                disabled={progress !== null}
              >
                {progress === null
                  ? "Upload artifact"
                  : progress === 100
                    ? "Processing upload…"
                    : `Uploading ${progress}%`}
              </Button>
              {progress !== null && (
                <>
                  <Progress
                    value={progress}
                    className="flex-1 min-w-28"
                    aria-label="Upload progress"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => xhr.current?.abort()}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {message && (
        <Alert>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      {resource.error && (
        <Alert variant="destructive">
          <AlertDescription>{resource.error}</AlertDescription>
        </Alert>
      )}

      <div className="divide-y">
        {resource.loading ? (
          <Skeleton className="h-20 w-full" aria-label="Loading artifacts" />
        ) : resource.data.length ? (
          resource.data.map((artifact) => (
            <div
              className="flex items-center justify-between gap-2 py-2.5 text-sm"
              key={artifact.key}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Box className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <div className="truncate font-medium" title={artifact.filename}>
                    {middle(artifact.filename)}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {bytes(artifact.size_bytes)} · {date(artifact.last_modified)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Badge
                  variant={
                    artifact.status === "validated" ? "secondary" : "outline"
                  }
                >
                  {artifact.status === "validated" ? "Verified" : "Pending"}
                </Badge>
                {owner && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete ${artifact.filename}`}
                    onClick={() => setDeleting(artifact)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          ))
        ) : (
          <p className="text-xs text-muted-foreground py-2">
            {model.provider === "gguf"
              ? "No artifacts uploaded. Upload a model file to get started."
              : "This runtime uses no uploaded model files."}
          </p>
        )}
      </div>

      {deleting && (
        <ConfirmDelete
          title="Delete artifact?"
          onClose={() => setDeleting(null)}
          action={async () => {
            await responseData(
              await request(
                `/models/${encodeURIComponent(model.id)}/artifacts/delete`,
                { method: "POST", body: JSON.stringify({ key: deleting.key }) },
              ),
            );
            resource.reload();
            notify("Artifact deleted", deleting.filename);
          }}
        >
          <p>
            <code className="font-mono text-xs">{deleting.filename}</code> ·{" "}
            {bytes(deleting.size_bytes)}
          </p>
          <p>
            Removing the active GGUF file can make this model unavailable for
            inference.
          </p>
        </ConfirmDelete>
      )}
    </section>
  );
}

function DeletionInventory({ model }: { model: Model }) {
  const resource = useResource<Artifact[]>(
    model.status === "active"
      ? `/models/${encodeURIComponent(model.id)}/artifacts`
      : null,
    [],
  );
  if (model.status !== "active")
    return (
      <p>Cleanup is already pending. Retrying continues the existing job.</p>
    );
  if (resource.error)
    return (
      <p className="text-amber-600 dark:text-amber-400">
        Artifact count unavailable. All model-owned files will be included.
      </p>
    );
  return (
    <p>
      {resource.loading
        ? "Checking stored artifacts…"
        : `${resource.data.length} artifacts · ${bytes(resource.data.reduce((sum, file) => sum + file.size_bytes, 0))}`}
    </p>
  );
}
