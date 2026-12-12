"use client";

import { useCallback, useEffect, useState } from "react";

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

export default function DashboardPage() {
  const [apiKey, setApiKey] = useState("rmm_ws_alpha_key");
  const [models, setModels] = useState<RegisteredModel[]>([]);
  const [usage, setUsage] = useState<UsageLog[]>([]);
  const [selectedModel, setSelectedModel] = useState("private-echo-v1");
  const [prompt, setPrompt] = useState("hello from RouteMyModel UI");
  const [stream, setStream] = useState(true);
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [newModelId, setNewModelId] = useState("");
  const [newProvider, setNewProvider] = useState<"deterministic" | "local_openai">("deterministic");
  const [newIsPublic, setNewIsPublic] = useState(false);

  const [artifactFile, setArtifactFile] = useState<File | null>(null);
  const [uploadResult, setUploadResult] = useState<string | null>(null);
  const [mintedKey, setMintedKey] = useState<string | null>(null);

  const authHeaders = useCallback(
    () => ({
      Authorization: `Bearer ${apiKey.trim()}`,
      "Content-Type": "application/json",
    }),
    [apiKey]
  );

  const loadWorkspaceData = useCallback(async () => {
    setError(null);
    try {
      const [mRes, uRes] = await Promise.all([
        fetch(`${API_BASE}/v1/models`, { headers: authHeaders() }),
        fetch(`${API_BASE}/v1/usage`, { headers: authHeaders() }),
      ]);
      if (!mRes.ok) throw new Error(`Models HTTP ${mRes.status}: ${await mRes.text()}`);
      if (!uRes.ok) throw new Error(`Usage HTTP ${uRes.status}: ${await uRes.text()}`);
      const mData: RegisteredModel[] = await mRes.json();
      const uData: UsageLog[] = await uRes.json();
      setModels(mData);
      setUsage(uData);
      if (mData.length > 0) {
        setSelectedModel((prev) => (mData.some((m) => m.id === prev) ? prev : mData[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace data");
    }
  }, [authHeaders]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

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
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          id: newModelId.trim(),
          provider: newProvider,
          is_public: newIsPublic,
        }),
      });
      if (!res.ok) throw new Error(`Register HTTP ${res.status}: ${await res.text()}`);
      setNewModelId("");
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register model");
    }
  };

  const handleDeleteModel = async (modelId: string) => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models/${encodeURIComponent(modelId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (!res.ok) throw new Error(`Delete HTTP ${res.status}: ${await res.text()}`);
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete model");
    }
  };

  const handleUploadArtifact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artifactFile) return;
    setError(null);
    setUploadResult(null);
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
      setUploadResult(`Uploaded ${data.key} (${data.size_bytes} bytes, sha256: ${data.sha256.slice(0, 12)}…)`);
      setArtifactFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload artifact");
    }
  };

  const handleRunInference = async (e: React.FormEvent) => {
    e.preventDefault();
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

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 md:p-10 font-sans">
      <div className="max-w-5xl mx-auto space-y-8">
        <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">RouteMyModel</h1>
            <p className="text-sm text-zinc-400">Multi-tenant inference control plane &amp; playground</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setApiKey("rmm_ws_alpha_key")}
              className="bg-zinc-800 hover:bg-zinc-700 text-xs px-2.5 py-1.5 rounded"
            >
              Demo A
            </button>
            <button
              type="button"
              onClick={() => setApiKey("rmm_ws_beta_key")}
              className="bg-zinc-800 hover:bg-zinc-700 text-xs px-2.5 py-1.5 rounded"
            >
              Demo B
            </button>
            <input
              type="text"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Workspace API Key"
              className="bg-zinc-900 border border-zinc-700 rounded px-3 py-1.5 text-sm w-48"
            />
            <button
              onClick={loadWorkspaceData}
              className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-3 py-1.5 rounded"
            >
              Load
            </button>
            <button
              type="button"
              onClick={handleMintKey}
              className="bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium px-3 py-1.5 rounded"
            >
              + New Key
            </button>
          </div>
        </header>

        {error && (
          <div className="bg-red-950/60 border border-red-700 text-red-200 px-4 py-3 rounded text-sm">
            {error}
          </div>
        )}

        {mintedKey && (
          <div className="bg-emerald-950/60 border border-emerald-700 text-emerald-200 px-4 py-3 rounded text-sm font-mono">
            New API key (copy now): {mintedKey}
          </div>
        )}

        <section className="grid md:grid-cols-2 gap-6">
          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-5 space-y-4">
            <h2 className="text-lg font-semibold">Model Catalog</h2>
            <ul className="space-y-2 text-sm">
              {models.length === 0 && (
                <li className="text-zinc-500">Click &ldquo;Load Workspace&rdquo; to fetch models.</li>
              )}
              {models.map((m) => (
                <li
                  key={m.id}
                  onClick={() => setSelectedModel(m.id)}
                  className={`cursor-pointer border rounded px-3 py-2 flex justify-between items-center ${
                    selectedModel === m.id ? "border-indigo-500 bg-zinc-800" : "border-zinc-800"
                  }`}
                >
                  <span className="font-mono">{m.id}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-zinc-400">
                      {m.provider} · {m.is_public ? "public" : "private"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteModel(m.id);
                      }}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <form onSubmit={handleRegisterModel} className="pt-3 border-t border-zinc-800 space-y-2">
              <div className="text-xs font-medium text-zinc-400 uppercase">Register Model</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newModelId}
                  onChange={(e) => setNewModelId(e.target.value)}
                  placeholder="model-id"
                  className="bg-zinc-950 border border-zinc-700 rounded px-2.5 py-1.5 text-sm flex-1"
                />
                <select
                  value={newProvider}
                  onChange={(e) =>
                    setNewProvider(e.target.value as "deterministic" | "local_openai")
                  }
                  className="bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm"
                >
                  <option value="deterministic">deterministic</option>
                  <option value="local_openai">local_openai</option>
                </select>
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={newIsPublic}
                    onChange={(e) => setNewIsPublic(e.target.checked)}
                  />
                  Public across workspaces
                </label>
                <button
                  type="submit"
                  className="bg-zinc-800 hover:bg-zinc-700 text-xs font-medium px-3 py-1.5 rounded"
                >
                  Register
                </button>
              </div>
            </form>

            <form onSubmit={handleUploadArtifact} className="pt-3 border-t border-zinc-800 space-y-2">
              <div className="text-xs font-medium text-zinc-400 uppercase">
                Upload Artifact to <span className="font-mono text-zinc-200">{selectedModel}</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  onChange={(e) => setArtifactFile(e.target.files?.[0] ?? null)}
                  className="text-xs text-zinc-300 flex-1"
                />
                <button
                  type="submit"
                  disabled={!artifactFile}
                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium px-3 py-1.5 rounded"
                >
                  Upload
                </button>
              </div>
              {uploadResult && <div className="text-xs text-emerald-400 font-mono">{uploadResult}</div>}
            </form>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-5 space-y-4">
            <h2 className="text-lg font-semibold">Inference Playground</h2>
            <form onSubmit={handleRunInference} className="space-y-3">
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  placeholder="Model ID"
                  className="bg-zinc-950 border border-zinc-700 rounded px-3 py-1.5 text-sm flex-1 font-mono"
                />
                <label className="flex items-center gap-1.5 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={stream}
                    onChange={(e) => setStream(e.target.checked)}
                  />
                  SSE Stream
                </label>
              </div>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium px-4 py-1.5 rounded"
              >
                {loading ? "Running..." : "Send"}
              </button>
            </form>
            <div className="bg-zinc-950 border border-zinc-800 rounded p-3 min-h-24 text-sm font-mono whitespace-pre-wrap">
              {reply || <span className="text-zinc-600">Response will appear here...</span>}
            </div>
          </div>
        </section>

        <section className="bg-zinc-900 border border-zinc-800 rounded-lg p-5 space-y-3">
          <h2 className="text-lg font-semibold">Recent Usage Logs</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-2 pr-4">Model</th>
                  <th className="py-2 pr-4">Provider</th>
                  <th className="py-2 pr-4">Stream</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {usage.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-4 font-mono">{log.model_id}</td>
                    <td className="py-2 pr-4">{log.provider}</td>
                    <td className="py-2 pr-4">{log.stream ? "SSE" : "JSON"}</td>
                    <td className="py-2 pr-4">{log.status_code}</td>
                    <td className="py-2 pr-4">{log.latency_ms} ms</td>
                  </tr>
                ))}
                {usage.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-3 text-zinc-500">
                      No usage logs loaded.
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