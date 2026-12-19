"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "../Icon";
import Drawer from "../Drawer";
import ConfirmDelete from "../ConfirmDelete";
import { API_BASE, responseData, useWorkspace } from "../WorkspaceShell";
import {
  type Model,
  type Artifact,
  useResource,
  bytes,
  middle,
  date,
} from "../data";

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
  const [register, setRegister] = useState(false);
  const [details, setDetails] = useState<Model | null>(null);
  const [deleting, setDeleting] = useState<Model | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const selected =
    models.data.find((m) => m.id === selectedId) ?? models.data[0];
  const visible = models.data
    .filter(
      (m) =>
        m.id.toLowerCase().includes(search.toLowerCase()) &&
        (!runtime || m.provider === runtime) &&
        (!visibility || m.is_public === (visibility === "public")) &&
        (!ownership || m.owner_workspace_id === connection.workspace_id) &&
        (!statusFilter ||
          (statusFilter === "active"
            ? m.status === "active"
            : m.status !== "active")),
    )
    .sort((a, b) =>
      sort === "id"
        ? a.id.localeCompare(b.id)
        : b.created_at.localeCompare(a.created_at),
    );
  useEffect(() => {
    if (!models.data.some((m) => m.status !== "active")) return;
    const timer = setInterval(models.reload, 5000);
    return () => clearInterval(timer);
  }, [models.data, models.reload]);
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
      setDetails(null);
      models.reload();
      setNotice("Model updated.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-title reveal">
        <div>
          <h1>Models</h1>
          <p>Manage models, visibility and artifacts.</p>
        </div>
        <button
          className="primary magnetic"
          onClick={() => {
            setError("");
            setRegister(true);
          }}
          onMouseMove={(e) => { if (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; const r=e.currentTarget.getBoundingClientRect(); e.currentTarget.style.transform=`translate(${(e.clientX-r.left-r.width/2)*0.12}px, ${(e.clientY-r.top-r.height/2)*0.12}px)`; }}
          onMouseLeave={(e) => { e.currentTarget.style.transform=''; }}
        >
          <Icon name="plus" />
          <span className="mag-label">Register model</span>
        </button>
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button
            className="icon-button"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            <Icon name="close" />
          </button>
        </div>
      )}
      {(error || models.error) && (
        <div className="error" role="alert">
          {error || models.error}
          <button onClick={models.reload}>Retry</button>
        </div>
      )}
      <div className="toolbar">
        <label className="search-field">
          <Icon name="search" />
          <input
            aria-label="Search model identifiers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search models…"
          />
        </label>
        <select
          aria-label="Filter runtime"
          value={runtime}
          onChange={(e) => setRuntime(e.target.value)}
        >
          <option value="">All runtimes</option>
          <option value="gguf">GGUF</option>
          <option value="deterministic">Deterministic</option>
          <option value="local_openai">OpenAI compatible</option>
        </select>
        <select
          aria-label="Filter visibility"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value)}
        >
          <option value="">All visibility</option>
          <option value="private">Private</option>
          <option value="public">Public</option>
        </select>
        <select
          aria-label="Filter ownership"
          value={ownership}
          onChange={(e) => setOwnership(e.target.value)}
        >
          <option value="">All accessible</option>
          <option value="owned">Owned by workspace</option>
        </select>
        <select
          aria-label="Filter status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="active">Registered</option>
          <option value="pending">Cleanup pending</option>
        </select>
        <select
          aria-label="Sort models"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="id">Identifier A–Z</option>
          <option value="created">Newest first</option>
        </select>
      </div>
      <div className="table-wrap">
        <table className="filter-reflow">
          <thead>
            <tr>
              <th>Model</th>
              <th className="hide-small">Runtime</th>
              <th>Visibility</th>
              <th className="hide-small">Status</th>
              <th className="hide-medium">Created</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {models.loading ? (
              <tr>
                <td colSpan={6}>
                  <div className="skeleton" />
                </td>
              </tr>
            ) : (
              visible.map((model) => (
                <tr
                  key={model.id}
                  className={selected?.id === model.id ? "selected-row" : ""}
                >
                  <td>
                    <button
                      className="model-select"
                      onClick={() => setSelectedId(model.id)}
                      aria-pressed={selected?.id === model.id}
                    >
                      <Icon name="models" />
                      <code title={model.id}>{model.id}</code>
                    </button>
                  </td>
                  <td className="hide-small">
                    {model.provider === "gguf"
                      ? "GGUF"
                      : model.provider === "deterministic"
                        ? "Deterministic"
                        : "OpenAI compatible"}
                  </td>
                  <td>
                    <span className="inline-label">
                      <Icon
                        name={model.is_public ? "globe" : "lock"}
                        size={14}
                      />
                      {model.is_public ? "Public" : "Private"}
                    </span>
                  </td>
                  <td className="hide-small">
                    <span
                      className={
                        model.status === "active" ? "muted" : "warning"
                      }
                    >
                      {model.status === "active"
                        ? "Registered"
                        : model.status === "deleting"
                          ? "Deleting"
                          : "Cleanup pending"}
                    </span>
                  </td>
                  <td className="hide-medium muted">
                    {new Date(model.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <button
                      className="icon-button"
                      aria-label={`Actions for ${model.id}`}
                      onClick={() => {
                        setSelectedId(model.id);
                        setDetails(model);
                      }}
                    >
                      <Icon name="more" />
                    </button>
                  </td>
                </tr>
              ))
            )}
            {!models.loading && !visible.length && (
              <tr>
                <td colSpan={6} className="empty">
                  {models.data.length
                    ? "No models match these filters."
                    : models.error
                      ? "Models could not be loaded."
                      : "No models registered. Register a model to get started."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="table-caption">
        <span className="badge-pop" key={`${visible.length}-${models.data.length}`}>{visible.length}</span> of {models.data.length} accessible models
      </p>
      {selected && selected.status === "active" && (
        <Artifacts key={selected.id} model={selected} />
      )}
      {selected && selected.status !== "active" && (
        <section className="empty">
          <h2>Cleanup pending</h2>
          <p>
            {selected.cleanup_error ??
              "The model is unavailable while its artifacts are removed."}
          </p>
          {selected.owner_workspace_id === connection.workspace_id && (
            <button onClick={() => setDeleting(selected)}>Retry cleanup</button>
          )}
        </section>
      )}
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
            <label>
              Model identifier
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
            <label>
              Runtime
              <select name="provider" defaultValue="gguf">
                <option value="gguf">GGUF · local llama.cpp</option>
                <option value="deterministic">
                  Deterministic · test runtime
                </option>
                <option value="local_openai">
                  OpenAI compatible · configured server
                </option>
              </select>
            </label>
            <fieldset>
              <legend>Visibility</legend>
              <label className="check-label">
                <input
                  type="radio"
                  name="visibility"
                  value="private"
                  defaultChecked
                />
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
      {details && (
        <Drawer title="Model details" onClose={() => setDetails(null)}>
          <div className="form-stack">
            <code className="break-anywhere">{details.id}</code>
            <dl>
              <dt>Owner</dt>
              <dd>
                <code>{details.owner_workspace_id}</code>
              </dd>
              <dt>Status</dt>
              <dd>{details.status}</dd>
            </dl>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(details.id);
                  setNotice("Model ID copied.");
                } catch {
                  setError(
                    "Clipboard unavailable. Select and copy the model ID.",
                  );
                }
              }}
            >
              Copy model ID
            </button>
            <Link
              className="button primary"
              href={`/playground?model=${encodeURIComponent(details.id)}`}
            >
              Open in Playground
            </Link>
            {details.owner_workspace_id === connection.workspace_id && (
              <>
                <label>
                  Runtime
                  <select
                    disabled={busy || details.status !== "active"}
                    value={details.provider}
                    onChange={(e) =>
                      update(details, { provider: e.target.value })
                    }
                  >
                    <option value="gguf">GGUF</option>
                    <option value="deterministic">Deterministic</option>
                    <option value="local_openai">OpenAI compatible</option>
                  </select>
                </label>
                <button
                  disabled={busy || details.status !== "active"}
                  onClick={() =>
                    update(details, { is_public: !details.is_public })
                  }
                >
                  <Icon name={details.is_public ? "lock" : "globe"} />
                  Make {details.is_public ? "private" : "public"}
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    setDeleting(details);
                    setDetails(null);
                  }}
                >
                  Delete model
                </button>
              </>
            )}
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </div>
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
    if (!resource.data.some((a) => a.status === "quarantine")) return;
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
    req.upload.onprogress = (e) => {
      if (e.lengthComputable)
        setProgress(Math.round((e.loaded / e.total) * 100));
    };
    req.onload = () => {
      setProgress(null);
      if (req.status === 201) {
        setMessage("Uploaded. Validation is pending.");
        setFile(null);
        resource.reload();
      } else {
        try {
          const error = JSON.parse(req.responseText);
          setMessage(
            typeof error.detail === "string"
              ? error.detail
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
      <div className="section-heading">
        <h2>Model artifacts</h2>
        <code title={model.id}>{middle(model.id)}</code>
        <button
          className="icon-button"
          onClick={resource.reload}
          aria-label="Refresh artifacts"
        >
          <Icon name="refresh" />
        </button>
      </div>
      {model.provider === "gguf" && owner && (
        <div className="upload-area">
          <div
            className="dropzone spotlight"
            onMouseMove={(e) => { const r=e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', `${e.clientX-r.left}px`); e.currentTarget.style.setProperty('--my', `${e.clientY-r.top}px`); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (progress === null) setFile(e.dataTransfer.files[0] ?? null);
            }}
          >
            <Icon name="upload" size={24} />
            <div>
              <strong>
                {file ? middle(file.name) : "Drop a model file or browse"}
              </strong>
              <p className="help">
                {file
                  ? `${bytes(file.size)} · ${model.id}`
                  : `GGUF model files${workspace.data.max_artifact_bytes ? ` · up to ${bytes(workspace.data.max_artifact_bytes)}` : ""}`}
              </p>
            </div>
            <button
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
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          {file && (
            <div className="upload-actions">
              <button
                className="primary"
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
                  <progress
                    max={100}
                    value={progress}
                    aria-label="Upload progress"
                  />
                  <button onClick={() => xhr.current?.abort()}>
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
          {message}
        </p>
      )}
      {resource.error && (
        <p role="alert" className="error">
          {resource.error}
        </p>
      )}
      <div className="table-wrap">
        <table className="filter-reflow">
          <thead>
            <tr>
              <th>File</th>
              <th>Size</th>
              <th>Status</th>
              <th className="hide-small">Uploaded</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resource.loading ? (
              <tr>
                <td colSpan={5}>
                  <div className="skeleton" />
                </td>
              </tr>
            ) : (
              resource.data.map((artifact) => (
                <tr key={artifact.key}>
                  <td>
                    <code title={artifact.filename}>
                      {middle(artifact.filename)}
                    </code>
                  </td>
                  <td>{bytes(artifact.size_bytes)}</td>
                  <td>
                    <span
                      className={
                        artifact.status === "validated" ? "success" : "warning"
                      }
                    >
                      {artifact.status === "validated"
                        ? "Verified"
                        : "Validation pending"}
                    </span>
                  </td>
                  <td className="hide-small muted">
                    {date(artifact.last_modified)}
                  </td>
                  <td>
                    {owner && (
                      <button
                        className="icon-button"
                        aria-label={`Delete ${artifact.filename}`}
                        onClick={() => setDeleting(artifact)}
                      >
                        <Icon name="trash" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
            {!resource.loading && !resource.data.length && (
              <tr>
                <td colSpan={5} className="empty">
                  {model.provider === "gguf"
                    ? "No artifacts uploaded. Upload a model file to get started."
                    : "This runtime uses no uploaded model files."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="table-caption">
        {resource.data.length} artifacts ·{" "}
        {bytes(resource.data.reduce((sum, a) => sum + a.size_bytes, 0))}
      </p>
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
