"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

interface RegisteredModel {
  id: string;
  owner_workspace_id: string;
  is_public: boolean;
  provider: string;
}

interface UsageLog {
  id: string;
  workspace_id: string;
  model_id: string;
  provider: string;
  stream: boolean;
  status_code: number;
  latency_ms: number;
  created_at: string;
}

interface ReadyResponse {
  status: string;
  checks?: Record<string, string>;
}

interface ModelArtifact {
  key: string;
  filename: string;
  status: string;
  size_bytes: number;
  last_modified: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function middleTruncate(filename: string): string {
  const limit = 36;
  if (filename.length <= limit) return filename;
  const dot = filename.lastIndexOf(".");
  const extension = dot > 0 ? filename.slice(dot) : "";
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const room = Math.max(1, limit - extension.length - 1);
  const head = Math.ceil(room / 2);
  const tail = room - head;
  return `${stem.slice(0, head)}…${tail ? stem.slice(-tail) : ""}${extension}`;
}

export default function DashboardPage() {
  const [apiKey, setApiKey] = useState("rmm_ws_alpha_key");
  const [models, setModels] = useState<RegisteredModel[]>([]);
  const [usage, setUsage] = useState<UsageLog[]>([]);
  const [readyState, setReadyState] = useState<"checking" | "ready" | "degraded">("checking");
  const [selectedModel, setSelectedModel] = useState("private-echo-v1");
  const [prompt, setPrompt] = useState("hello from RouteMyModel UI");
  const [stream, setStream] = useState(true);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [newModelId, setNewModelId] = useState("");
  const [newProvider, setNewProvider] = useState<"deterministic" | "local_openai" | "gguf">("gguf");
  const [newIsPublic, setNewIsPublic] = useState(false);
  const [registering, setRegistering] = useState(false);

  const [artifacts, setArtifacts] = useState<ModelArtifact[]>([]);
  const [artifactFile, setArtifactFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadResult, setUploadResult] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mintedKey, setMintedKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [modelSearch, setModelSearch] = useState("");
  const [undoModels, setUndoModels] = useState<RegisteredModel[]>([]);
  const [deletingModelId, setDeletingModelId] = useState<string | null>(null);
  const [restoringModelId, setRestoringModelId] = useState<string | null>(null);
  const [visibilityUpdatingId, setVisibilityUpdatingId] = useState<string | null>(null);
  const undoTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const authHeaders = useCallback(
    () => ({
      Authorization: `Bearer ${apiKey.trim()}`,
      "Content-Type": "application/json",
    }),
    [apiKey]
  );

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [mRes, uRes, rRes] = await Promise.all([
        fetch(`${API_BASE}/v1/models`, { headers: authHeaders() }),
        fetch(`${API_BASE}/v1/usage`, { headers: authHeaders() }),
        fetch(`${API_BASE}/ready`).catch(() => null),
      ]);
      if (rRes && rRes.ok) {
        const rData: ReadyResponse = await rRes.json();
        setReadyState(rData.status === "ready" ? "ready" : "degraded");
      } else {
        setReadyState("degraded");
      }
      if (!mRes.ok) throw new Error(`Models HTTP ${mRes.status}: ${await mRes.text()}`);
      if (!uRes.ok) throw new Error(`Usage HTTP ${uRes.status}: ${await uRes.text()}`);
      const mData: RegisteredModel[] = await mRes.json();
      const uData: UsageLog[] = await uRes.json();
      setError(null);
      setModels(mData);
      setUsage(uData);
      if (mData.length > 0) {
        setSelectedModel((prev) => (mData.some((m) => m.id === prev) ? prev : mData[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace data");
    }
  }, [authHeaders]);

  const loadArtifacts = useCallback(
    async (modelId: string) => {
      if (!modelId) {
        setArtifacts([]);
        return;
      }
      try {
        const res = await fetch(
          `${API_BASE}/v1/models/${encodeURIComponent(modelId)}/artifacts`,
          { headers: { Authorization: `Bearer ${apiKey.trim()}` } }
        );
        if (!res.ok) {
          setArtifacts([]);
          return;
        }
        const data: ModelArtifact[] = await res.json();
        setArtifacts(data);
      } catch {
        setArtifacts([]);
      }
    },
    [apiKey]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadWorkspaceData();
    });
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadArtifacts(selectedModel);
    });
    return () => {
      active = false;
    };
  }, [selectedModel, loadArtifacts]);

  useEffect(() => () => {
    undoTimers.current.forEach((timer) => clearTimeout(timer));
  }, []);

  const avgLatencyMs = useMemo(() => {
    if (usage.length === 0) return 0;
    const total = usage.reduce((acc, item) => acc + item.latency_ms, 0);
    return Math.round(total / usage.length);
  }, [usage]);

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(label);
      setTimeout(() => setCopiedId((prev) => (prev === label ? null : prev)), 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  const handleMintKey = async () => {
    setError(null);
    setMintedKey(null);
    try {
      const res = await fetch(`${API_BASE}/v1/keys`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (!res.ok) throw new Error(`Key HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      setMintedKey(data.api_key);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create API key");
    }
  };

  const handleRegisterModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModelId.trim()) return;
    setError(null);
    setRegistering(true);
    try {
      const createdId = newModelId.trim();
      const res = await fetch(`${API_BASE}/v1/models`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          id: createdId,
          provider: newProvider,
          is_public: newIsPublic,
        }),
      });
      if (!res.ok) throw new Error(`Register HTTP ${res.status}: ${await res.text()}`);
      setNewModelId("");
      setSelectedModel(createdId);
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register model");
    } finally {
      setRegistering(false);
    }
  };

  const handleDeleteModel = async (model: RegisteredModel) => {
    setDeletingModelId(model.id);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models/${encodeURIComponent(model.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (!res.ok) throw new Error(`Delete HTTP ${res.status}: ${await res.text()}`);
      setModels((current) => current.filter((item) => item.id !== model.id));
      setSelectedModel((current) => current === model.id ? "" : current);
      setUndoModels((current) => [...current.filter((item) => item.id !== model.id), model]);
      const oldTimer = undoTimers.current.get(model.id);
      if (oldTimer) clearTimeout(oldTimer);
      undoTimers.current.set(model.id, setTimeout(() => {
        setUndoModels((current) => current.filter((item) => item.id !== model.id));
        undoTimers.current.delete(model.id);
      }, 5000));
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete model");
    } finally {
      setDeletingModelId(null);
    }
  };

  const handleUndoDelete = async (model: RegisteredModel) => {
    clearTimeout(undoTimers.current.get(model.id));
    undoTimers.current.delete(model.id);
    setRestoringModelId(model.id);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ id: model.id, provider: model.provider, is_public: model.is_public }),
      });
      if (!res.ok) throw new Error(`Restore HTTP ${res.status}: ${await res.text()}`);
      setUndoModels((current) => current.filter((item) => item.id !== model.id));
      setSelectedModel(model.id);
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore model");
    } finally {
      setRestoringModelId(null);
    }
  };

  const handleToggleModelVisibility = async (model: RegisteredModel) => {
    setVisibilityUpdatingId(model.id);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models/${encodeURIComponent(model.id)}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ is_public: !model.is_public }),
      });
      if (res.status === 403) {
        throw new Error(`You can only change visibility for models owned by this workspace (${model.id}).`);
      }
      if (!res.ok) throw new Error(`Visibility HTTP ${res.status}: ${await res.text()}`);
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to change model visibility");
    } finally {
      setVisibilityUpdatingId(null);
    }
  };

  const handleSwitchProvider = async (
    modelId: string,
    provider: "deterministic" | "local_openai" | "gguf"
  ) => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models/${encodeURIComponent(modelId)}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ provider }),
      });
      if (!res.ok) throw new Error(`Update HTTP ${res.status}: ${await res.text()}`);
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update provider");
    }
  };

  const handleUploadArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artifactFile || uploading) return;
    setError(null);
    setUploadResult(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", artifactFile);
      const res = await fetch(
        `${API_BASE}/v1/models/${encodeURIComponent(selectedModel)}/artifacts`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey.trim()}` },
          body: form,
        }
      );
      if (!res.ok) throw new Error(`Upload HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      setUploadResult(
        `Quarantined ${data.key} (${formatBytes(data.size_bytes)}, sha256: ${data.sha256.slice(0, 12)}…) — queued for validation`
      );
      setArtifactFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadArtifacts(selectedModel);
      setTimeout(() => {
        void loadArtifacts(selectedModel);
      }, 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload artifact");
    } finally {
      setUploading(false);
    }
  };

  const runInference = async () => {
    if (loading || !prompt.trim()) return;
    setError(null);
    setReply("");
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/chat/completions`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          model: selectedModel,
          messages: [{ role: "user", content: prompt }],
          stream,
        }),
      });
      if (!res.ok) throw new Error(`Inference HTTP ${res.status}: ${await res.text()}`);

      if (!stream) {
        const data = await res.json();
        setReply(data.choices?.[0]?.message?.content ?? "");
      } else if (res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const payload = line.slice(6).trim();
            if (payload === "[DONE]") break;
            const frame = JSON.parse(payload);
            const delta = frame.choices?.[0]?.delta?.content;
            if (delta) setReply((prev) => prev + delta);
          }
        }
      }
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inference failed");
    } finally {
      setLoading(false);
    }
  };

  const handleRunInference = async (e: React.FormEvent) => {
    e.preventDefault();
    await runInference();
  };

  const isAlpha = apiKey.trim() === "rmm_ws_alpha_key";
  const isBeta = apiKey.trim() === "rmm_ws_beta_key";
  const modelToSwitch = models.find(
    (model) =>
      model.id === selectedModel &&
      model.provider !== "gguf" &&
      artifacts.some((artifact) => artifact.filename.toLowerCase().endsWith(".gguf"))
  );
  const query = modelSearch.trim().toLowerCase();
  const visibleModels = models.filter(
    (model) => !query || model.id.toLowerCase().includes(query) || model.provider.toLowerCase().includes(query)
  );

  return (
    <main className="min-h-svh text-zinc-100 px-4 py-6 md:px-8 md:py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Control Bar */}
        <header className="rounded-xl border border-zinc-800/90 bg-[#0d1117] px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 shadow-lg shadow-black/30">
          <div className="flex items-center gap-3.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center font-mono text-sm font-bold text-emerald-400">
              RM
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-semibold tracking-tight text-white">RouteMyModel</h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium border ${
                    readyState === "ready"
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                      : readyState === "checking"
                        ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                        : "bg-amber-500/10 text-amber-300 border-amber-500/30"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      readyState === "ready"
                        ? "bg-emerald-400"
                        : readyState === "checking"
                          ? "bg-zinc-400"
                          : "bg-amber-400"
                    }`}
                  />
                  {readyState === "ready" ? "Cluster Ready" : readyState === "checking" ? "Checking" : "Degraded"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Multi-tenant inference gateway · Quarantine pipeline ·{" "}
                <a
                  href={`${API_BASE}/docs`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
                >
                  API Docs
                </a>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-[#07090d] p-0.5 border border-zinc-800">
              <button
                type="button"
                onClick={() => setApiKey("rmm_ws_alpha_key")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  isAlpha
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Demo A (ws-alpha)
              </button>
              <button
                type="button"
                onClick={() => setApiKey("rmm_ws_beta_key")}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                  isBeta
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Demo B (ws-beta)
              </button>
            </div>

            <input
              type="text"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Workspace API Key"
              aria-label="Workspace API Key"
              className="bg-[#07090d] border border-zinc-800 focus:border-emerald-500/60 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 w-44 sm:w-52"
            />
            <button
              type="button"
              onClick={loadWorkspaceData}
              className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-medium px-3 py-1.5 rounded-lg transition cursor-pointer"
            >
              Load workspace
            </button>
            <button
              type="button"
              onClick={handleMintKey}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition cursor-pointer"
            >
              Create API key
            </button>
          </div>
        </header>

        {/* Alerts */}
        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3">
            <span className="font-mono break-all">{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-300 hover:text-white shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {undoModels.length > 0 && (
          <div className="fixed bottom-4 right-4 z-50 flex max-h-[50svh] w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 overflow-y-auto" aria-live="polite">
            {undoModels.map((model) => (
              <div
                key={model.id}
                role="status"
                className="toast-enter flex items-center justify-between gap-3 rounded-lg border border-emerald-700/60 bg-emerald-950 px-4 py-3 text-sm text-emerald-100 shadow-lg shadow-emerald-950/40"
              >
                <span className="min-w-0 break-all">Deleted model <code>{model.id}</code></span>
                <button
                  type="button"
                  onClick={() => void handleUndoDelete(model)}
                  disabled={restoringModelId !== null}
                  aria-label={`Undo deletion of ${model.id}`}
                  className="shrink-0 rounded px-2 py-1 font-medium text-emerald-200 underline underline-offset-2 hover:text-white disabled:opacity-50"
                >
                  {restoringModelId === model.id ? "Restoring…" : "Undo"}
                </button>
              </div>
            ))}
          </div>
        )}

        {mintedKey && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono break-all">
              <span className="text-emerald-400 font-sans font-semibold mr-2">New API Key:</span>
              {mintedKey}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyText("minted", mintedKey)}
                className="bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-2.5 py-1 rounded text-emerald-200 cursor-pointer"
              >
                {copiedId === "minted" ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => setApiKey(mintedKey)}
                className="bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 rounded text-white font-medium cursor-pointer"
              >
                Use Key
              </button>
            </div>
          </div>
        )}

        {/* Telemetry Summary Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d1117] px-4 py-3.5">
            <div className="text-xs uppercase tracking-wider text-zinc-400">Visible Models</div>
            <div className="mt-1 text-2xl font-semibold font-mono text-white">{models.length}</div>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d1117] px-4 py-3.5">
            <div className="text-xs uppercase tracking-wider text-zinc-400">Workspace Requests</div>
            <div className="mt-1 text-2xl font-semibold font-mono text-white">{usage.length}</div>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d1117] px-4 py-3.5">
            <div className="text-xs uppercase tracking-wider text-zinc-400">Avg Inference Latency</div>
            <div className="mt-1 text-2xl font-semibold font-mono text-emerald-400">{avgLatencyMs} ms</div>
          </div>
        </section>

        {/* Main Workspace Grid */}
        <section className="grid lg:grid-cols-12 gap-6">
          {/* Left Column: Catalog + Register + Artifact Upload */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
                  Model Catalog
                </h2>
                <input
                  type="search"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Filter by model or provider"
                  aria-label="Filter models by model ID or provider"
                  className="w-full sm:w-52 bg-[#07090d] border border-zinc-800 focus:border-emerald-500/60 rounded-lg px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600"
                />
              </div>

              <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1 text-sm">
                {models.length === 0 && (
                  <li className="text-zinc-500 text-xs py-4 text-center border border-dashed border-zinc-800 rounded-lg">
                    No models visible for this workspace. Register one below.
                  </li>
                )}
                {models.length > 0 && visibleModels.length === 0 && (
                  <li className="text-zinc-500 text-xs py-4 text-center border border-dashed border-zinc-800 rounded-lg">
                    No models match “{modelSearch}”. Clear the filter to see all models.
                  </li>
                )}
                {visibleModels.map((m) => {
                  const isSelected = selectedModel === m.id;
                  const isDeleting = deletingModelId === m.id;
                  return (
                    <li
                      key={m.id}
                      className={`flex items-center justify-between gap-2 overflow-hidden rounded-lg border transition-all duration-200 ease-out motion-reduce:transition-none ${
                        isDeleting ? "max-h-0 border-transparent p-0 opacity-0" : "max-h-24 px-3.5 py-2.5"
                      } ${
                        isSelected
                          ? "border-emerald-500/70 bg-emerald-500/10"
                          : "border-zinc-800 bg-[#07090d]/70 hover:border-zinc-700"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedModel(m.id)}
                        aria-pressed={isSelected}
                        className="min-w-0 flex-1 cursor-pointer text-left motion-reduce:transition-none"
                      >
                        <div className="truncate font-mono text-xs font-medium text-white">{m.id}</div>
                        <div className="mt-1 flex items-center gap-1.5 text-xs">
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-zinc-300">{m.provider}</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleModelVisibility(m)}
                        disabled={visibilityUpdatingId !== null || deletingModelId !== null}
                        aria-pressed={m.is_public}
                        aria-label={`${m.is_public ? "Make private" : "Make public"}: ${m.id}`}
                        className={`shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-xs transition disabled:cursor-wait disabled:opacity-50 ${m.is_public ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25" : "bg-zinc-800/80 text-zinc-400 hover:bg-zinc-700"}`}
                      >
                        {visibilityUpdatingId === m.id ? "Saving…" : m.is_public ? "public" : "private"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteModel(m)}
                        disabled={deletingModelId !== null}
                        aria-label={`Delete model ${m.id}`}
                        className="shrink-0 rounded px-2 py-1 text-xs text-zinc-500 transition hover:text-rose-400 disabled:cursor-wait disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Register Model */}
              <form onSubmit={handleRegisterModel} className="pt-4 border-t border-zinc-800/80 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Register Model
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={newModelId}
                    onChange={(e) => setNewModelId(e.target.value)}
                    placeholder="e.g. smollm2-135m"
                    className="bg-[#07090d] border border-zinc-800 focus:border-emerald-500/60 rounded-lg px-3 py-1.5 text-xs font-mono flex-1"
                  />
                  <select
                    value={newProvider}
                    onChange={(e) =>
                      setNewProvider(e.target.value as "deterministic" | "local_openai" | "gguf")
                    }
                    className="bg-[#07090d] border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="gguf">gguf (llama.cpp)</option>
                    <option value="deterministic">deterministic</option>
                    <option value="local_openai">local_openai</option>
                  </select>
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newIsPublic}
                      onChange={(e) => setNewIsPublic(e.target.checked)}
                      className="accent-emerald-500 rounded"
                    />
                    Public across workspaces
                  </label>
                  <button
                    type="submit"
                    disabled={registering || !newModelId.trim()}
                    className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 border border-zinc-700 text-xs font-medium px-3.5 py-1.5 rounded-lg transition cursor-pointer"
                  >
                    {registering ? "Registering…" : "Register model"}
                  </button>
                </div>
              </form>
            </div>

            {/* Artifact Upload Card */}
            <form
              onSubmit={handleUploadArtifact}
              className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Upload Model Artifact
                </div>
                <span className="font-mono text-xs rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-2 py-0.5 truncate max-w-44">
                  {selectedModel}
                </span>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) setArtifactFile(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-lg border border-dashed px-4 py-5 text-center transition ${
                  dragActive
                    ? "border-emerald-400 bg-emerald-500/10"
                    : artifactFile
                      ? "border-emerald-500/50 bg-[#07090d]"
                      : "border-zinc-700 bg-[#07090d]/70 hover:border-zinc-500"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={(e) => setArtifactFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                {artifactFile ? (
                  <div className="space-y-1">
                    <div className="font-mono text-xs text-emerald-300 truncate" title={artifactFile.name}>
                      {middleTruncate(artifactFile.name)}
                    </div>
                    <div className="text-xs text-zinc-400">
                      {formatBytes(artifactFile.size)} · Click to change file
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-zinc-200">
                      Drop a <span className="font-mono text-emerald-300">.gguf</span> / model file here, or{" "}
                      <span className="text-emerald-400 underline underline-offset-2">browse</span>
                    </div>
                    <div className="text-xs text-zinc-500">
                      Uploads to MinIO quarantine/ and triggers Redpanda SHA-256 validation
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={!artifactFile || uploading}
                aria-busy={uploading}
                aria-label={
                  uploading
                    ? `Uploading ${artifactFile?.name ?? "artifact"} to quarantine`
                    : artifactFile
                      ? `Upload ${artifactFile.name} to ${selectedModel}`
                      : "Select a file above to enable upload"
                }
                className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
              >
                {uploading ? "Uploading to quarantine…" : artifactFile ? "Upload artifact" : "Select a file above"}
              </button>

              {uploadResult && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300 font-mono break-all">
                  {uploadResult}
                </div>
              )}

              <div className="pt-3 border-t border-zinc-800/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Stored Artifacts ({artifacts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => loadArtifacts(selectedModel)}
                    className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    Refresh artifacts
                  </button>
                </div>

                {artifacts.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-2">
                    No artifacts uploaded for <span className="font-mono">{selectedModel}</span> yet.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {artifacts.map((art) => (
                      <li
                        key={art.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#07090d] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-zinc-200 truncate" title={art.filename}>{middleTruncate(art.filename)}</div>
                          <div className="text-xs text-zinc-500">{formatBytes(art.size_bytes)}</div>
                        </div>
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 text-xs font-mono ${
                            art.status === "validated"
                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          }`}
                        >
                          {art.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {modelToSwitch && (
                  <button
                    type="button"
                    onClick={() => handleSwitchProvider(modelToSwitch.id, "gguf")}
                    className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium px-3 py-1.5 transition cursor-pointer"
                  >
                    Switch {modelToSwitch.id} to GGUF Runner
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Right Column: Inference Playground */}
          <div className="lg:col-span-7 rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
                Inference Playground
              </h2>
              <span className="text-xs text-zinc-500 font-mono">
                POST /v1/chat/completions
              </span>
            </div>

            <form onSubmit={handleRunInference} className="space-y-3">
              <div className="flex flex-wrap gap-3 items-center">
                <input
                  type="text"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  placeholder="Model ID"
                  className="bg-[#07090d] border border-zinc-800 focus:border-emerald-500/60 rounded-lg px-3 py-1.5 text-xs flex-1 min-w-44 font-mono text-zinc-100"
                />
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={stream}
                    onChange={(e) => setStream(e.target.checked)}
                    className="accent-emerald-500 rounded"
                  />
                  SSE Stream
                </label>
              </div>

              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    runInference();
                  }
                }}
                placeholder="Enter a prompt..."
                className="w-full bg-[#07090d] border border-zinc-800 focus:border-emerald-500/60 rounded-lg px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600"
              />

              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-500">Tip: Ctrl/Cmd + Enter to send</span>
                <button
                  type="submit"
                  disabled={loading || !prompt.trim()}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold px-4 py-2 rounded-lg transition cursor-pointer"
                >
                  {loading ? "Streaming…" : "Send prompt"}
                </button>
              </div>
            </form>

            <div className="flex-1 flex flex-col rounded-lg border border-zinc-800 bg-[#07090d] overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/40">
                <span className="text-xs font-mono text-zinc-400">Assistant Output</span>
                {reply && (
                  <button
                    type="button"
                    onClick={() => copyText("reply", reply)}
                    className="text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    {copiedId === "reply" ? "Copied" : "Copy"}
                  </button>
                )}
              </div>
              <div className="p-4 min-h-48 text-sm font-mono whitespace-pre-wrap text-zinc-100 leading-relaxed">
                {reply ? (
                  <>
                    {reply}
                    {loading && stream && (
                      <span className="inline-block w-2 h-4 ml-1 bg-emerald-400 animate-pulse align-middle" />
                    )}
                  </>
                ) : (
                  <span className="text-zinc-600">
                    {loading ? "Waiting for model response…" : "The response will appear here."}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Recent Usage Logs */}
        <section className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">
              Recent Usage Logs
            </h2>
            <span className="text-xs text-zinc-500">Isolated per workspace</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Model</th>
                  <th className="py-2.5 pr-4 font-medium">Provider</th>
                  <th className="py-2.5 pr-4 font-medium">Mode</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium">Latency</th>
                  <th className="py-2.5 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {usage.map((log) => (
                  <tr key={log.id} className="hover:bg-zinc-900/40">
                    <td className="py-2.5 pr-4 font-mono text-zinc-200">{log.model_id}</td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-400">{log.provider}</td>
                    <td className="py-2.5 pr-4">
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-xs font-mono text-zinc-300">
                        {log.stream ? "SSE" : "JSON"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-mono ${
                          log.status_code < 400
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {log.status_code < 400 ? "OK" : "Error"} · {log.status_code}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-zinc-300">{log.latency_ms} ms</td>
                    <td className="py-2.5 text-zinc-500 font-mono">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
                {usage.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-zinc-500">
                      No usage logs recorded yet for this workspace.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
