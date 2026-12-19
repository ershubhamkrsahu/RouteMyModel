"use client";
import { useEffect, useRef, useState } from "react";
import { useResource, type Model } from "../data";
import { responseData, useWorkspace } from "../WorkspaceShell";
import Icon from "../Icon";
const elapsedNow = () => performance.now();
interface Turn {
  prompt: string;
  response: string;
}
export default function Playground() {
  const { request, connection } = useWorkspace();
  const models = useResource<Model[]>("/models", []);
  const [selected, setSelected] = useState("");
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [stream, setStream] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const available = models.data.filter((m) => m.status === "active");
  const modelId =
    available.find((m) => m.id === selected)?.id ?? available[0]?.id ?? "";
  useEffect(() => {
    const candidate = new URLSearchParams(window.location.search).get("model");
    if (candidate) {
      const timer = setTimeout(() => setSelected(candidate), 0);
      return () => clearTimeout(timer);
    }
  }, []);
  useEffect(() => () => controller.current?.abort(), []);
  async function send(text = prompt) {
    if (busy || !text.trim() || !modelId) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError("");
    setStatus("Connecting…");
    setTurns((current) => [...current, { prompt: text, response: "" }]);
    setPrompt("");
    const start = elapsedNow();
    let accumulated = "";
    let lastPaint = 0;
    function paint(force = false) {
      if (!force && elapsedNow() - lastPaint < 40) return;
      lastPaint = elapsedNow();
      setTurns((current) =>
        current.map((turn, i) =>
          i === current.length - 1 ? { ...turn, response: accumulated } : turn,
        ),
      );
    }
    try {
      const response = await request("/chat/completions", {
        method: "POST",
        signal: abort.signal,
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: "user", content: text }],
          stream,
        }),
      });
      if (!response.ok) await responseData(response);
      if (!stream) {
        const body = await response.json();
        accumulated = body.choices?.[0]?.message?.content ?? "";
      } else {
        if (!response.body)
          throw new Error("The server returned no response stream.");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let completed = false;
        try {
          while (true) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value, { stream: !done });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const data = line.slice(5).trim();
              if (data === "[DONE]") {
                completed = true;
                continue;
              }
              const frame = JSON.parse(data);
              if (frame.error)
                throw new Error(
                  frame.error.message ?? "Provider failed during streaming.",
                );
              accumulated += frame.choices?.[0]?.delta?.content ?? "";
              paint();
              setStatus("Streaming…");
            }
            if (done) break;
          }
        } finally {
          reader.releaseLock();
        }
        if (!completed)
          throw new Error(
            "The response stream ended early. You can retry the request.",
          );
      }
      setStatus(
        `Completed · ${Math.round(elapsedNow() - start).toLocaleString()} ms`,
      );
    } catch (e) {
      if (abort.signal.aborted) setStatus("Generation stopped");
      else {
        setError((e as Error).message);
        setStatus("Request failed");
      }
    } finally {
      paint(true);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-title">
        <div>
          <h1>Playground</h1>
          <p>Test inference in {connection.workspace_name}.</p>
        </div>
        <button
          disabled={busy || !turns.length}
          onClick={() => {
            setTurns([]);
            setError("");
            setStatus("");
          }}
        >
          Clear conversation
        </button>
      </div>
      <div className="playground-layout">
        <section className="conversation-panel">
          <div className="toolbar">
            <label className="model-picker">
              Model
              <select
                value={modelId}
                onChange={(e) => setSelected(e.target.value)}
                disabled={busy}
                aria-label="Model ID"
              >
                <option value="" disabled>
                  {models.loading ? "Loading models…" : "Choose a model"}
                </option>
                {available.map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.id} · {m.provider}
                  </option>
                ))}
              </select>
            </label>
            <span className="muted" role="status">
              {status}
            </span>
          </div>
          <div className="conversation" aria-live="polite" aria-busy={busy}>
            {!turns.length && (
              <div className="empty">
                <Icon name="playground" size={28} />
                <h2>Send a prompt</h2>
                <p>Select an available model to test its response.</p>
              </div>
            )}
            {turns.map((turn, index) => (
              <article key={index} className="turn">
                <div>
                  <span className="eyebrow">YOU</span>
                  <p>{turn.prompt}</p>
                </div>
                <div>
                  <span className="eyebrow">MODEL</span>
                  <pre>
                    {turn.response ||
                      (busy && index === turns.length - 1
                        ? "Waiting for response…"
                        : "No response received.")}
                  </pre>
                  {turn.response && (
                    <button
                      className="text-button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(turn.response);
                          setStatus("Response copied");
                        } catch {
                          setError(
                            "Clipboard unavailable. Select and copy the response.",
                          );
                        }
                      }}
                    >
                      Copy response
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
          {(error || models.error) && (
            <p className="error" role="alert">
              {error || models.error}
            </p>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <label className="sr-only" htmlFor="prompt">
              Prompt
            </label>
            <textarea
              id="prompt"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Write a prompt…"
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <div className="composer-actions">
              {turns.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => send(turns[turns.length - 1].prompt)}
                >
                  Retry last prompt
                </button>
              )}
              {busy ? (
                <button
                  type="button"
                  onClick={() => controller.current?.abort()}
                >
                  Stop generation
                </button>
              ) : (
                <button
                  className="primary"
                  disabled={!modelId || !prompt.trim()}
                >
                  Send prompt
                  <Icon name="arrow" />
                </button>
              )}
            </div>
          </form>
        </section>
        <aside className="inference-settings">
          <h2>Request settings</h2>
          <label className="check-label">
            <input
              type="checkbox"
              checked={stream}
              onChange={(e) => setStream(e.target.checked)}
              disabled={busy}
            />
            Stream response
          </label>
          <details>
            <summary>Request details</summary>
            <p className="help">
              Each request sends the current prompt. Context length and output
              limits are configured by the runtime.
            </p>
            <code className="break-anywhere">POST /v1/chat/completions</code>
            <p className="help">Model: {modelId || "Not selected"}</p>
          </details>
        </aside>
      </div>
    </>
  );
}
