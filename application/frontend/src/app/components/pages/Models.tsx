"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "../Icon";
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

function statusClass(status: string) {
  return status === "active" ? "active" : status === "deleting" ? "failed" : "pending";
}

export default function Models() {
  const { connection, request, refresh } = useWorkspace();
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
  const [deleting, setDeleting] = useState<Model | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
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
    { key: "runtime", label: runtimeLabel(runtime), value: runtime, clear: () => setRuntime("") },
    { key: "visibility", label: visibility === "public" ? "Public" : "Private", value: visibility, clear: () => setVisibility("") },
    { key: "ownership", label: "Owned by workspace", value: ownership, clear: () => setOwnership("") },
    { key: "status", label: statusFilter === "active" ? "Registered" : "Cleanup pending", value: statusFilter, clear: () => setStatusFilter("") },
    { key: "sort", label: sort === "id" ? "Identifier A–Z" : "Newest first", value: sort === "id" ? "" : "created", clear: () => setSort("id") },
  ];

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
            is_public: values.get("visibility") === "public",
          }),
        }),
      );
      setSelectedId(model.id);
      setRegister(false);
      setDirty(false);
      models.reload();
      setNotice(
        "Model registered. Select a file to upload for GGUF inference.",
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
      setNotice("Model updated.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyId(model: Model) {
    try {
      await navigator.clipboard.writeText(model.id);
      setNotice("Model ID copied.");
    } catch {
      setError("Clipboard unavailable. Select and copy the model ID.");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">CATALOG</span>
          <h1>Models</h1>
          <p>Registered models, runtimes and validated artifacts.</p>
        </div>
        <div className="actions">
          <button
            className="btn--primary"
            onClick={() => {
              setError("");
              setRegister(true);
            }}
          >
            <Icon name="plus" />
            Register model
          </button>
        </div>
      </div>

      {notice && (
        <div className="toast-stack"><div className="toast ok" role="status">
          <span>{notice}</span>
          <button
            className="icon-button btn--sm"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            <Icon name="close" />
          </button>
        </div></div>
      )}
      {(error || models.error) && (
        <div className="notice error" role="alert">
          <span>{error || models.error}</span>
          <button className="btn--sm" onClick={models.reload}>
            Retry
          </button>
        </div>
      )}

      <div className="split">
        <div className="catalog-col">
          <div className="toolbar">
            <label className="search-field">
              <Icon name="search" />
              <input
                aria-label="Search model identifiers"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search models…"
              />
            </label>
            <div className="filter-wrap"><button aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}>Filters {filters.filter((item) => item.value).length || ""}</button>{filterOpen && <div className="filter-pop">
            <Select label="Filter runtime" value={runtime} onChange={setRuntime} options={[{ value: "", label: "All runtimes" }, { value: "gguf", label: "GGUF" }, { value: "deterministic", label: "Deterministic" }, { value: "local_openai", label: "OpenAI compatible" }]} />
            <Select label="Filter visibility" value={visibility} onChange={setVisibility} options={[{ value: "", label: "All visibility" }, { value: "private", label: "Private" }, { value: "public", label: "Public" }]} />
            <Select label="Filter ownership" value={ownership} onChange={setOwnership} options={[{ value: "", label: "All accessible" }, { value: "owned", label: "Owned by workspace" }]} />
            <Select label="Filter status" value={statusFilter} onChange={setStatusFilter} options={[{ value: "", label: "All statuses" }, { value: "active", label: "Registered" }, { value: "pending", label: "Cleanup pending" }]} />
            <button className="btn--sm" onClick={() => setFilterOpen(false)}>Done</button>
            </div>}</div>
            <Select label="Sort models" value={sort} onChange={setSort} options={[{ value: "id", label: "Identifier A–Z" }, { value: "created", label: "Newest first" }]} />
            <div className="view-switch" aria-label="Catalog view">
              <button aria-label="Grid view" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
                <Icon name="overview" size={16} />
              </button>
              <button aria-label="List view" aria-pressed={view === "list"} onClick={() => setView("list")}>
                <Icon name="usage" size={16} />
              </button>
            </div>
          </div>

          <div className="chips">
            {search && (
              <span className="chip">
                “{search}”
                <button aria-label="Clear search" onClick={() => setSearch("")}>
                  <Icon name="close" size={12} />
                </button>
              </span>
            )}
            {filters
              .filter((filter) => filter.value)
              .map((filter) => (
                <span className="chip" key={filter.key}>
                  {filter.label}
                  <button
                    aria-label={`Clear ${filter.key} filter`}
                    onClick={() => clearFilter(filter.key)}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </span>
              ))}
          </div>

          <p className="result-count">
            {visible.length} of {models.data.length} accessible models
          </p>

          {models.loading ? (
            <div className="skeleton" aria-label="Loading models" />
          ) : !visible.length ? (
            <div className="empty">
              <Icon name="models" size={28} />
              <strong>
                {models.data.length
                  ? "No models match these filters."
                  : models.error
                    ? "Models could not be loaded."
                    : "No models registered."}
              </strong>
              <p>
                {models.data.length
                  ? "Clear a filter or search term to see more models."
                  : "Register a model to start routing inference."}
              </p>
            </div>
          ) : view === "grid" ? (
            <div className="card-grid">
              {visible.map((model, index) => (
                <button
                  key={model.id}
                  className={`model-card ${selected?.id === model.id ? "selected" : ""}`}
                  onClick={() => setSelectedId(model.id)}
                  aria-pressed={selected?.id === model.id}
                  title={`Inspect ${model.id}`}
                >
                  <span className="card-preview">
                    <ModelArtwork workspaceId={connection.workspace_id} modelId={model.id} />
                    <span className="card-index">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="card-pick" aria-hidden="true" />
                    <span className={`card-status status ${statusClass(model.status)}`}>
                      <i />
                      {statusLabel(model.status)}
                    </span>
                  </span>
                  <span className="card-foot">
                    <span className="truncate">
                      <span className="name">{model.id}</span>
                      <span className="meta">
                        {runtimeLabel(model.provider)} · {date(model.created_at)}
                      </span>
                    </span>
                    <span className="card-vis">
                      <Icon name={model.is_public ? "globe" : "lock"} size={13} />
                      {model.is_public ? "Public" : "Private"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="list-rows">
              {visible.map((model) => (
                <button
                  key={model.id}
                  className={`list-row ${selected?.id === model.id ? "selected" : ""}`}
                  onClick={() => setSelectedId(model.id)}
                  aria-pressed={selected?.id === model.id}
                >
                  <span className="thumb">
                    <ModelArtwork workspaceId={connection.workspace_id} modelId={model.id} mini />
                  </span>
                  <span className="truncate">
                    <span className="name">{model.id}</span>
                    <span className="sub">Owned by {model.owner_workspace_id}</span>
                  </span>
                  <span className="runtime muted">{runtimeLabel(model.provider)}</span>
                  <span className="visibility">
                    <Icon name={model.is_public ? "globe" : "lock"} size={13} />{" "}
                    {model.is_public ? "Public" : "Private"}
                  </span>
                  <span className="created muted">{date(model.created_at)}</span>
                  <span className={`status ${statusClass(model.status)}`}>
                    <i />
                    {statusLabel(model.status)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rule" aria-hidden="true" />
        <aside className="inspector" aria-label="Model inspector">
          {!selected ? (
            <div className="empty">
              <Icon name="models" size={28} />
              <strong>No model selected</strong>
              <p>Choose a model from the catalog to inspect its details.</p>
            </div>
          ) : (
            <div className="inspector-fade" key={selected.id}>
              <div className="inspector-top">
                <div>
                  <span className="eyebrow">INSPECTOR</span>
                  <h2 className="inspector-name">{selected.id}</h2>
                </div>
                <button
                  className="copy-id"
                  onClick={() => void copyId(selected)}
                  aria-label="Copy model ID"
                >
                  <Icon name="check" size={13} />
                  Copy model ID
                </button>
              </div>
              <div className="inspector-actions">
                <Link
                  className="btn btn--sm"
                  href={`/playground?model=${encodeURIComponent(selected.id)}`}
                >
                  Open in Playground
                  <Icon name="arrow" size={14} />
                </Link>
                {owner(selected) && selected.status === "active" && (
                  <button
                    className="btn btn--sm"
                    disabled={busy}
                    onClick={() =>
                      void update(selected, { is_public: !selected.is_public })
                    }
                  >
                    <Icon name={selected.is_public ? "lock" : "globe"} size={14} />
                    Make {selected.is_public ? "private" : "public"}
                  </button>
                )}
              </div>

              {selected.status !== "active" && (
                <div className="notice" role="status">
                  <span>
                    {selected.cleanup_error ??
                      "This model is unavailable while its artifacts are removed."}
                  </span>
                </div>
              )}

              <dl className="meta-rows">
                <div className="meta-row">
                  <dt>Runtime</dt>
                  <dd>{runtimeLabel(selected.provider)}</dd>
                </div>
                <div className="meta-row">
                  <dt>Visibility</dt>
                  <dd>{selected.is_public ? "Public" : "Private"}</dd>
                </div>
                <div className="meta-row">
                  <dt>Status</dt>
                  <dd>
                    <span className={`status ${statusClass(selected.status)}`}>
                      <i />
                      {statusLabel(selected.status)}
                    </span>
                  </dd>
                </div>
                <div className="meta-row">
                  <dt>Owner</dt>
                  <dd className="mono">{selected.owner_workspace_id}</dd>
                </div>
                <div className="meta-row">
                  <dt>Created</dt>
                  <dd>{date(selected.created_at)}</dd>
                </div>
              </dl>

              {owner(selected) && (
                <div className="form-stack">
                  {selected.status === "active" && (
                    <label className="field">
                      <span>Runtime</span>
                      <Select
                        label="Runtime"
                        disabled={busy}
                        value={selected.provider}
                        onChange={(value) => void update(selected, { provider: value })}
                        options={[
                          { value: "gguf", label: "GGUF" },
                          { value: "deterministic", label: "Deterministic" },
                          { value: "local_openai", label: "OpenAI compatible" },
                        ]}
                      />
                    </label>
                  )}
                  <div className="composer-actions">
                    {selected.status !== "active" && (
                      <button
                        className="btn--sm"
                        onClick={() => setDeleting(selected)}
                      >
                        Retry cleanup
                      </button>
                    )}
                    <button
                      className="btn--danger btn--sm"
                      onClick={() => {
                        setDeleting(selected);
                      }}
                    >
                      Delete model
                    </button>
                  </div>
                </div>
              )}

              {selected.status === "active" && (
                <Artifacts key={selected.id} model={selected} />
              )}
            </div>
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
            className="form-stack"
            onSubmit={registerModel}
            onChange={() => setDirty(true)}
          >
            <label className="field">
              <span>Model identifier</span>
              <input
                name="id"
                required
                pattern="[A-Za-z0-9][A-Za-z0-9._-]*"
                maxLength={128}
                placeholder="my-model-v1"
                autoFocus
              />
              <span className="help">
                Letters, numbers, dots, underscores and hyphens. Start with a
                letter or number.
              </span>
            </label>
            <label className="field">
              <span>Runtime</span>
              <Select name="provider" label="Runtime" defaultValue="gguf" options={[{ value: "gguf", label: "GGUF · local llama.cpp" }, { value: "deterministic", label: "Deterministic · test runtime" }, { value: "local_openai", label: "OpenAI compatible · configured server" }]} />
            </label>
            <fieldset>
              <legend>Visibility</legend>
              <label className="check-label">
                <input type="radio" name="visibility" value="private" defaultChecked />
                Private
              </label>
              <p className="help">Only this workspace can use the model.</p>
              <label className="check-label">
                <input type="radio" name="visibility" value="public" />
                Public
              </label>
              <p className="help">
                Other authenticated workspaces can discover and use the model.
              </p>
            </fieldset>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Registering…" : "Register model"}
            </button>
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
            setNotice(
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
    </>
  );
}

function Artifacts({ model }: { model: Model }) {
  const { request, connection } = useWorkspace();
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
      } else {
        try {
          const body = JSON.parse(req.responseText);
          setMessage(
            typeof body.detail === "string"
              ? body.detail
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
    <section className="artifacts-section">
      <div className="artifact-head">
        <strong>Model artifacts</strong>
        <span className="result-count">
          {resource.data.length} ·{" "}
          {bytes(resource.data.reduce((sum, item) => sum + item.size_bytes, 0))}
        </span>
        <button
          className="icon-button btn--sm"
          onClick={resource.reload}
          aria-label="Refresh artifacts"
          title="Refresh artifacts"
        >
          <Icon name="refresh" size={15} />
        </button>
      </div>

      {model.provider === "gguf" && owner && (
        <div className="upload-area">
          <div
            className="dropzone"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (progress === null) setFile(event.dataTransfer.files[0] ?? null);
            }}
          >
            <Icon name="upload" size={22} />
            <span>
              <strong>{file ? middle(file.name) : "Drop a GGUF file"}</strong>
              <span className="help">
                {file
                  ? `${bytes(file.size)} · ${model.id}`
                  : workspace.data.max_artifact_bytes
                    ? `Up to ${bytes(workspace.data.max_artifact_bytes)}`
                    : "Validation runs after upload"}
              </span>
            </span>
            <button
              className="btn--sm"
              onClick={() => input.current?.click()}
              disabled={progress !== null}
            >
              Browse
            </button>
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
            <div className="upload-actions">
              <button
                className="btn--sm btn--primary"
                onClick={upload}
                disabled={progress !== null}
              >
                {progress === null
                  ? "Upload artifact"
                  : progress === 100
                    ? "Processing upload…"
                    : `Uploading ${progress}%`}
              </button>
              {progress !== null && (
                <>
                  <span
                    className="progress-seg"
                    role="progressbar"
                    aria-label="Upload progress"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    {Array.from({ length: 10 }, (_, index) => (
                      <i
                        key={index}
                        className={progress >= (index + 1) * 10 ? "on" : ""}
                      />
                    ))}
                  </span>
                  <button className="btn--sm" onClick={() => xhr.current?.abort()}>
                    Cancel upload
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {message && (
        <p role="status" className="notice">
          <span>{message}</span>
        </p>
      )}
      {resource.error && (
        <p role="alert" className="error">
          {resource.error}
        </p>
      )}

      <div className="meta-rows">
        {resource.loading ? (
          <div className="skeleton" aria-label="Loading artifacts" />
        ) : resource.data.length ? (
          resource.data.map((artifact) => (
            <div className="artifact-row" key={artifact.key}>
              <Icon name="models" size={15} />
              <span className="truncate">
                <span className="filename" title={artifact.filename}>
                  {middle(artifact.filename)}
                </span>
                <span className="sub">
                  {bytes(artifact.size_bytes)} · {date(artifact.last_modified)}
                </span>
              </span>
              <span className="truncate">
                <span
                  className={`status ${artifact.status === "validated" ? "active" : "pending"}`}
                >
                  <i />
                  {artifact.status === "validated" ? "Verified" : "Pending"}
                </span>
                {owner && (
                  <button
                    className="icon-button btn--sm"
                    aria-label={`Delete ${artifact.filename}`}
                    onClick={() => setDeleting(artifact)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </span>
            </div>
          ))
        ) : (
          <p className="help">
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
            setMessage("Artifact deleted.");
          }}
        >
          <p>
            <code>{deleting.filename}</code> · {bytes(deleting.size_bytes)}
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
      <p className="muted">
        Cleanup is already pending. Retrying continues the existing job.
      </p>
    );
  if (resource.error)
    return (
      <p className="warning">
        Artifact count unavailable. All model-owned files will be included.
      </p>
    );
  return (
    <p className="muted">
      {resource.loading
        ? "Checking stored artifacts…"
        : `${resource.data.length} artifacts · ${bytes(resource.data.reduce((sum, file) => sum + file.size_bytes, 0))}`}
    </p>
  );
}
