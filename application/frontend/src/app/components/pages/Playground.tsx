"use client";

import { useEffect, useRef, useState } from "react";
import { useResource, type Model } from "../data";
import { responseData, useWorkspace } from "../WorkspaceShell";
import Icon from "../Icon";
import Select from "../Select";
import ModelArtwork from "../ModelArtwork";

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
  const available = models.data.filter((model) => model.status === "active");
  const modelId =
    available.find((model) => model.id === selected)?.id ?? available[0]?.id ?? "";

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
        current.map((turn, index) =>
          index === current.length - 1 ? { ...turn, response: accumulated } : turn,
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
      <div className="page-head">
        <div>
          <span className="eyebrow">INFERENCE</span>
          <h1>Playground</h1>
          <p>Test inference in {connection.workspace_name}.</p>
        </div>
        <div className="actions">
          <button
            className="btn--sm"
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
      </div>

      <div className="chat-layout">
        <section className="chat-column">
          <div className="toolbar">
            <label className="model-picker field">
              <span>Model</span>
              <Select
                label="Model ID"
                value={modelId}
                onChange={setSelected}
                disabled={busy}
                options={[
                  {
                    value: "",
                    label: models.loading ? "Loading models…" : "Choose a model",
                  },
                  ...available.map((model) => ({
                    value: model.id,
                    label: `${model.id} · ${model.provider}`,
                  })),
                ]}
              />
            </label>
            <span className="muted" role="status">
              {status}
            </span>
          </div>

          <div className="conversation" aria-live="polite" aria-busy={busy}>
            {!turns.length && (
              <div className="chat-empty">
                <div className="empty-art">
                  <ModelArtwork seed="playground" />
                </div>
                <h2>Send a prompt</h2>
                <p>Select an available model to test its response.</p>
              </div>
            )}
            {turns.map((turn, index) => (
              <article className="msg user" key={index}>
                <div className="bubble">{turn.prompt}</div>
                <div className="msg-meta">
                  <span>YOU</span>
                </div>
              </article>
            ))}
            {turns.map((turn, index) => (
              <article className="msg assistant" key={`response-${index}`}>
                <div className="bubble">
                  {turn.response ||
                    (busy && index === turns.length - 1
                      ? "Waiting for response…"
                      : "No response received.")}
                </div>
                <div className="msg-meta">
                  <span>{modelId || "MODEL"}</span>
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
            onSubmit={(event) => {
              event.preventDefault();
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
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Write a prompt…"
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <div className="composer-actions">
              {turns.length > 0 && (
                <button
                  type="button"
                  className="btn--sm"
                  disabled={busy}
                  onClick={() => send(turns[turns.length - 1].prompt)}
                >
                  Retry last prompt
                </button>
              )}
              {busy ? (
                <button
                  type="button"
                  className="btn--sm"
                  onClick={() => controller.current?.abort()}
                >
                  Stop generation
                </button>
              ) : (
                <button
                  className="btn--primary"
                  disabled={!modelId || !prompt.trim()}
                >
                  Send prompt
                  <Icon name="arrow" size={15} />
                </button>
              )}
            </div>
          </form>
        </section>

        <div className="rule" aria-hidden="true" />
        <aside className="chat-inspector">
          <div className="subhead">
            <h2>Request settings</h2>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={stream}
              onChange={(event) => setStream(event.target.checked)}
              disabled={busy}
            />
            <span className="toggle-track" aria-hidden="true">
              <span className="toggle-thumb" />
            </span>
            <span>Stream response</span>
          </label>
          <dl className="meta-rows">
            <div className="meta-row">
              <dt>Model</dt>
              <dd className="mono">{modelId || "Not selected"}</dd>
            </div>
            <div className="meta-row">
              <dt>Workspace</dt>
              <dd>{connection.workspace_name}</dd>
            </div>
          </dl>
          <details className="panel-section">
            <summary>Request details</summary>
            <p className="help">
              Each request sends the current prompt. Context length and output
              limits are configured by the runtime.
            </p>
            <code className="break-anywhere">POST /v1/chat/completions</code>
          </details>
        </aside>
      </div>
    </>
  );
}
