"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useWorkspaceKey } from "./WorkspaceShell";
import Icon from "./Icon";
import type { IconName } from "./Icon";
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

export type DashboardSection = "overview" | "models" | "playground" | "usage" | "keys";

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

interface WorkspaceApiKey {
  id: string;
  workspace_id: string;
  is_active: boolean;
  created_at: string;
}

const sectionDetails: Record<DashboardSection, { title: string; description: string }> = {
  overview: { title: "Overview", description: "Workspace health and activity." },
  models: { title: "Models", description: "Register models, manage visibility, and validate artifacts." },
  playground: { title: "Playground", description: "Send a prompt to a registered model." },
  usage: { title: "Usage", description: "Recent inference requests for this workspace." },
  keys: { title: "API keys", description: "Create, use, and revoke workspace credentials." },
};

const sectionIcons: Record<DashboardSection, IconName> = {
  overview: "overview",
  models: "models",
  playground: "playground",
  usage: "usage",
  keys: "keys",
};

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

export default function DashboardPage({ section }: { section: DashboardSection }) {
  const { apiKey, selectAccount, accounts, addAccount, removeAccount, workspaceRevision, addUndoModel } = useWorkspaceKey();
  const [models, setModels] = useState<RegisteredModel[]>([]);
  const [usage, setUsage] = useState<UsageLog[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [readyState, setReadyState] = useState<"checking" | "ready" | "degraded">("checking");
  const [selectedModel, setSelectedModel] = useState("");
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
  const [deletingModelId, setDeletingModelId] = useState<string | null>(null);
  const [visibilityUpdatingId, setVisibilityUpdatingId] = useState<string | null>(null);
  const [workspaceKeys, setWorkspaceKeys] = useState<WorkspaceApiKey[]>([]);
  const [keysLoading, setKeysLoading] = useState(section === "keys");
  const [creatingKey, setCreatingKey] = useState(false);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);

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
      setSelectedModel((prev) => mData.some((m) => m.id === prev) ? prev : mData[0]?.id ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace data");
    }
  }, [authHeaders]);

  const loadApiKeys = useCallback(async () => {
    setKeysLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/keys`, {
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (!res.ok) throw new Error(`Keys HTTP ${res.status}: ${await res.text()}`);
      setWorkspaceKeys(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load API keys");
    } finally {
      setKeysLoading(false);
    }
  }, [apiKey]);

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
    Promise.resolve().then(async () => {
      if (!active) return;
      setWorkspaceLoading(true);
      await loadWorkspaceData();
      if (active) setWorkspaceLoading(false);
    });
    return () => {
      active = false;
    };
  }, [loadWorkspaceData, workspaceRevision]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadArtifacts(selectedModel);
    });
    return () => {
      active = false;
    };
  }, [selectedModel, loadArtifacts]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active && section === "keys") void loadApiKeys();
    });
    return () => {
      active = false;
    };
  }, [section, loadApiKeys]);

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
    setCreatingKey(true);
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
      addAccount(`Key · ${data.id}`, data.api_key, data.id);
      await loadApiKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create API key");
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (key: WorkspaceApiKey) => {
    setRevokingKeyId(key.id);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/keys/${encodeURIComponent(key.id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (res.status === 400) {
        throw new Error("This is the API key currently in use. Switch to another key before revoking it.");
      }
      if (!res.ok) throw new Error(`Revoke HTTP ${res.status}: ${await res.text()}`);
      const account = accounts.find((item) => item.keyId === key.id);
      if (account) removeAccount(account.apiKey);
      await loadApiKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke API key");
    } finally {
      setRevokingKeyId(null);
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
      addUndoModel({ id: model.id, provider: model.provider, is_public: model.is_public }, apiKey);
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete model");
    } finally {
      setDeletingModelId(null);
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
    if (loading || !prompt.trim() || !selectedModel) return;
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
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                <Icon name={sectionIcons[section]} size={18} />
              </span>
              <h1 className="text-xl font-semibold tracking-tight text-white">{sectionDetails[section].title}</h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${
                  readyState === "ready"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : readyState === "checking"
                      ? "border-zinc-700 bg-zinc-800 text-zinc-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${readyState === "ready" ? "bg-emerald-400" : readyState === "checking" ? "bg-zinc-400" : "bg-amber-400"}`} />
                {readyState === "ready" ? "Cluster Ready" : readyState === "checking" ? "Checking" : "Degraded"}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {sectionDetails[section].description} {"· "}
              <a href={`${API_BASE}/docs`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-400 underline underline-offset-2 hover:text-emerald-300">
                API docs
                <Icon name="arrow" size={11} />
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="workspace-account">Workspace account</label>
            <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#07090d] pl-2.5">
              <Icon name="workspace" size={15} className="text-emerald-400" />
              <select
              id="workspace-account"
              value={apiKey}
              onChange={(e) => selectAccount(e.target.value)}
              className="max-w-52 bg-transparent py-1.5 pr-2 text-xs text-zinc-200"
            >
              {accounts.map((account) => <option key={account.apiKey} value={account.apiKey}>{account.label}</option>)}
            </select>
            </div>
            <details className="relative text-xs">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-900"><Icon name="plus" size={14} />Add account</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                addAccount(String(form.get("accountName") ?? ""), String(form.get("accountKey") ?? ""));
                event.currentTarget.reset();
              }} className="absolute right-0 z-30 mt-2 w-72 space-y-2 rounded-lg border border-zinc-700 bg-[#0d1117] p-3 shadow-xl shadow-black/40">
                <label className="block text-zinc-400">Account name<input name="accountName" required maxLength={40} className="mt-1 w-full rounded border border-zinc-700 bg-[#07090d] px-2 py-1.5 text-zinc-100" placeholder="Production" /></label>
                <label className="block text-zinc-400">Workspace API key<input name="accountKey" required className="mt-1 w-full rounded border border-zinc-700 bg-[#07090d] px-2 py-1.5 font-mono text-zinc-100" placeholder="rmm_…" autoComplete="off" /></label>
                <p className="text-zinc-500">Keys are saved in this browser.</p>
                <button type="submit" className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-600">Save account</button>
                {!accounts.find((account) => account.apiKey === apiKey)?.label.startsWith("Demo ") && <button type="button" onClick={() => removeAccount(apiKey)} className="ml-2 rounded px-2 py-1.5 text-rose-300 hover:bg-rose-950">Remove selected</button>}
              </form>
            </details>
            <button
              type="button"
              onClick={() => {
                void loadWorkspaceData();
                if (section === "keys") void loadApiKeys();
              }}
              className="inline-flex items-center gap-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 text-xs font-medium px-3 py-2 rounded-lg transition cursor-pointer"
            >
              <Icon name="refresh" size={14} /> Refresh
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

        {section === "keys" && mintedKey && (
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
                onClick={() => selectAccount(mintedKey)}
                className="bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 rounded text-white font-medium cursor-pointer"
              >
                Use Key
              </button>
            </div>
          </div>
        )}

        {section === "overview" && (
          <>
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d1117] px-4 py-3.5 transition-colors hover:border-zinc-700">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-zinc-400"><span>Visible Models</span><Icon name="models" /></div>
            <div className="mt-1 text-2xl font-semibold font-mono text-white">{workspaceLoading ? <span aria-hidden="true" className="block h-7 w-10 animate-pulse rounded bg-zinc-800" /> : <span className="skeleton-handoff">{models.length}</span>}</div>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d1117] px-4 py-3.5 transition-colors hover:border-zinc-700">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-zinc-400"><span>Workspace Requests</span><Icon name="usage" /></div>
            <div className="mt-1 text-2xl font-semibold font-mono text-white">{workspaceLoading ? <span aria-hidden="true" className="block h-7 w-10 animate-pulse rounded bg-zinc-800" /> : <span className="skeleton-handoff">{usage.length}</span>}</div>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-[#0d1117] px-4 py-3.5 transition-colors hover:border-zinc-700">
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-zinc-400"><span>Avg Inference Latency</span><Icon name="playground" /></div>
            <div className="mt-1 text-2xl font-semibold font-mono text-emerald-400">{workspaceLoading ? <span aria-hidden="true" className="block h-7 w-20 animate-pulse rounded bg-zinc-800" /> : <span className="skeleton-handoff">{avgLatencyMs} ms</span>}</div>
          </div>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {[
            { href: "/models", title: "Models", icon: "models" as const, detail: `${workspaceLoading ? "Loading model count" : `${models.length} visible`} · register models and manage artifacts` },
            { href: "/playground", title: "Playground", icon: "playground" as const, detail: "Run a completion against a selected model" },
            { href: "/usage", title: "Usage", icon: "usage" as const, detail: `${workspaceLoading ? "Loading request count" : `${usage.length} recent requests`} · inspect status and latency` },
          ].map((item) => (
            <Link key={item.href} href={item.href} className="group rounded-xl border border-zinc-800 bg-[#0d1117] p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/30 hover:bg-[#10161c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400">
              <span className="flex items-center justify-between text-sm font-semibold text-zinc-100"><span className="flex items-center gap-2"><Icon name={item.icon} size={16} />{item.title}</span><Icon name="arrow" size={14} /></span>
              <span className="mt-2 block text-xs leading-relaxed text-zinc-400">{item.detail}</span>
            </Link>
          ))}
        </section>
          </>
        )}

        {(section === "models" || section === "playground") && (
        <section className={section === "models" ? "space-y-6" : "grid gap-6"}>
          {section === "models" && (
          <div className="space-y-6">
            <div className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-zinc-200">
                  <Icon name="models" size={16} className="text-emerald-400" /> Model Catalog
                </h2>
                <label className="flex w-full items-center gap-2 rounded-lg border border-zinc-800 bg-[#07090d] px-3 text-zinc-500 transition focus-within:border-emerald-500/60 sm:w-60">
                  <Icon name="search" size={14} />
                  <input
                    type="search"
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="Filter models"
                    aria-label="Filter models by model ID or provider"
                    className="w-full bg-transparent py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
                  />
                </label>
              </div>

              <ul className="flex max-h-60 flex-col gap-2 overflow-y-auto pr-1 text-sm">
                {workspaceLoading && [0, 1, 2].map((item) => (
                  <li key={item} aria-hidden="true" className="h-14 animate-pulse rounded-lg bg-zinc-800/70" />
                ))}
                {!workspaceLoading && models.length === 0 && (
                  <li className="text-zinc-500 text-xs py-4 text-center border border-dashed border-zinc-800 rounded-lg">
                    No models visible for this workspace. Register one below.
                  </li>
                )}
                {!workspaceLoading && models.length > 0 && visibleModels.length === 0 && (
                  <li className="text-zinc-500 text-xs py-4 text-center border border-dashed border-zinc-800 rounded-lg">
                    No models match “{modelSearch}”. Clear the filter to see all models.
                  </li>
                )}
                {!workspaceLoading && visibleModels.map((m) => {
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
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs transition disabled:cursor-wait disabled:opacity-50 ${m.is_public ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20" : "border-zinc-700/70 bg-zinc-800/70 text-zinc-400 hover:bg-zinc-700"}`}
                      >
                        <Icon name={m.is_public ? "globe" : "lock"} size={12} />
                        {visibilityUpdatingId === m.id ? "Saving…" : m.is_public ? "public" : "private"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteModel(m)}
                        disabled={deletingModelId !== null}
                        aria-label={`Delete model ${m.id}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs text-zinc-500 transition hover:text-rose-400 disabled:cursor-wait disabled:opacity-50"
                      >
                        <Icon name="trash" size={13} />
                        Delete
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* Register Model */}
              <form onSubmit={handleRegisterModel} className="pt-4 border-t border-zinc-800/80 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  <Icon name="plus" size={14} /> Register Model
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
                      className="toggle-switch"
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
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  <Icon name="upload" size={14} /> Upload Model Artifact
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
                  <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    <Icon name="models" size={13} />
                    Stored Artifacts ({artifacts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => loadArtifacts(selectedModel)}
                    className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1"><Icon name="refresh" size={13} />Refresh</span>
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
          )}

          {section === "playground" && (
          <div className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-zinc-200">
                <Icon name="playground" size={16} className="text-emerald-400" /> Inference Playground
              </h2>
              <span className="text-xs text-zinc-500 font-mono">
                POST /v1/chat/completions
              </span>
            </div>

            <form onSubmit={handleRunInference} className="space-y-3">
              <div className="flex flex-wrap gap-3 items-center">
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  aria-label="Model ID"
                  required
                  className="bg-[#07090d] border border-zinc-800 focus:border-emerald-500/60 rounded-lg px-3 py-1.5 text-xs flex-1 min-w-44 font-mono text-zinc-100"
                >
                  <option value="" disabled>{models.length ? "Choose a model" : "No models available"}</option>
                  {models.map((model) => <option key={model.id} value={model.id}>{model.id} · {model.provider}</option>)}
                </select>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={stream}
                    onChange={(e) => setStream(e.target.checked)}
                    className="toggle-switch"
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
                  disabled={loading || !prompt.trim() || !selectedModel}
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
          )}
        </section>
        )}

        {(section === "usage" || section === "overview") && (
        <section className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-300">{section === "overview" ? "Recent usage" : "Usage logs"}</h2>
            {section === "overview" ? (
              <Link href="/usage" className="text-xs text-emerald-400 underline underline-offset-2 hover:text-emerald-300">View all usage</Link>
            ) : (
              <span className="text-xs text-zinc-500">Isolated per workspace</span>
            )}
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
                {workspaceLoading ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-zinc-500">Loading usage…</td>
                  </tr>
                ) : (section === "overview" ? usage.slice(0, 5) : usage).map((log) => (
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
                {!workspaceLoading && usage.length === 0 && (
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
        )}

        {section === "keys" && (
          <section className="rounded-xl border border-zinc-800/90 bg-[#0d1117] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800 pb-4">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100"><Icon name="keys" size={16} className="text-emerald-400" /> Workspace API keys</h2>
                <p className="mt-1 text-xs text-zinc-400">New key values are shown once. Store them somewhere safe.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleMintKey()}
                disabled={creatingKey}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white transition hover:bg-emerald-600 disabled:opacity-50"
              >
                <Icon name="plus" size={14} />
                {creatingKey ? "Creating key…" : "Create API key"}
              </button>
            </div>
            <ul className="mt-4 space-y-2">
              {keysLoading && [0, 1].map((item) => (
                <li key={item} aria-hidden="true" className="h-14 animate-pulse rounded-lg bg-zinc-800/70" />
              ))}
              {!keysLoading && workspaceKeys.length === 0 && (
                <li className="rounded-lg border border-dashed border-zinc-800 px-4 py-6 text-center text-xs text-zinc-500">No API keys found for this workspace.</li>
              )}
              {!keysLoading && workspaceKeys.map((key) => (
                <li key={key.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 px-3 py-3">
                  <div>
                    <code className="text-xs text-zinc-200">{key.id}</code>
                    <div className="mt-1 text-xs text-zinc-500">Created {new Date(key.created_at).toLocaleString()}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`rounded px-2 py-1 text-xs ${key.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"}`}>
                      {key.is_active ? "Active" : "Revoked"}
                    </span>
                    {key.is_active && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeKey(key)}
                        disabled={revokingKeyId !== null}
                        aria-label={`Revoke API key ${key.id}`}
                        className="rounded px-2 py-1 text-xs text-zinc-400 transition hover:text-rose-300 disabled:opacity-50"
                      >
                        {revokingKeyId === key.id ? "Revoking…" : "Revoke key"}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
