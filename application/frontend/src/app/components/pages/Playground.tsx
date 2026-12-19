"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  Alert,
  AlertDescription,
  Button,
  Card,
  Separator,
  Spinner,
  Switch,
  Textarea,
  Window,
} from "@bruceblay/materia-ui";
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
  const { request, connection, notify } = useWorkspace();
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
    available.find((model) => model.id === selected)?.id ??
    available[0]?.id ??
    "";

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
          index === current.length - 1
            ? { ...turn, response: accumulated }
            : turn,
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
        if (!response.body) {
          throw new Error("The server returned no response stream.");
        }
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
              if (frame.error) {
                throw new Error(
                  frame.error.message ?? "Provider failed during streaming.",
                );
              }
              accumulated += frame.choices?.[0]?.delta?.content ?? "";
              paint();
              setStatus("Streaming…");
            }
            if (done) break;
          }
        } finally {
          reader.releaseLock();
        }
        if (!completed) {
          throw new Error(
            "The response stream ended early. You can retry the request.",
          );
        }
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
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy || !turns.length}
            onClick={() => {
              setTurns([]);
              setError("");
              setStatus("");
            }}
          >
            Clear conversation
          </Button>
        </div>
      </div>

      <div className="chat-layout">
        <section className="chat-column">
          <div className="toolbar">
            <div className="model-picker field">
              <span>Model</span>
              <Select
                label="Model ID"
                value={modelId}
                onChange={setSelected}
                disabled={busy}
                options={[
                  {
                    value: "",
                    label: models.loading
                      ? "Loading models…"
                      : "Choose a model",
                  },
                  ...available.map((model) => ({
                    value: model.id,
                    label: `${model.id} · ${model.provider}`,
                  })),
                ]}
              />
            </div>
            <span className="muted" role="status">
              {status}
            </span>
          </div>

          <div className="conversation" aria-live="polite" aria-busy={busy}>
            {!turns.length && (
              <Window className="chat-empty">
                <div className="empty-art">
                  <ModelArtwork seed="playground" />
                </div>
                <h2>Send a prompt</h2>
                <p className="muted">
                  Select an available model to test its response.
                </p>
              </Window>
            )}
            {turns.map((turn, index) => (
              <Fragment key={index}>
                <article className="msg user">
                  <Window compact className="bubble">
                    {turn.prompt}
                  </Window>
                  <div className="msg-meta">
                    <span>YOU</span>
                  </div>
                </article>
                <article className="msg assistant">
                  <Window compact className="bubble">
                    {turn.response ? (
                      turn.response
                    ) : busy && index === turns.length - 1 ? (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 10,
                        }}
                      >
                        <Spinner label="Waiting for response" />
                        <span>Waiting for response…</span>
                      </span>
                    ) : (
                      "No response received."
                    )}
                  </Window>
                  <div className="msg-meta">
                    <span>{modelId || "MODEL"}</span>
                    {turn.response && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(turn.response);
                            notify("Response copied");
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
              </Fragment>
            ))}
          </div>

          {(error || models.error) && (
            <Alert variant="destructive" style={{ marginBottom: 12 }}>
              <AlertDescription>{error || models.error}</AlertDescription>
            </Alert>
          )}

          <Window className="composer">
            <form
              className="form-stack"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <label className="sr-only" htmlFor="prompt">
                Prompt
              </label>
              <Textarea
                id="prompt"
                rows={3}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Write a prompt… (Ctrl+Enter to send)"
                onKeyDown={(event) => {
                  if (
                    (event.ctrlKey || event.metaKey) &&
                    event.key === "Enter"
                  ) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              <div className="composer-actions">
                {turns.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => send(turns[turns.length - 1].prompt)}
                  >
                    Retry last prompt
                  </Button>
                )}
                {busy ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => controller.current?.abort()}
                  >
                    Stop generation
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={!modelId || !prompt.trim()}
                  >
                    Send prompt
                    <Icon name="arrow" size={15} />
                  </Button>
                )}
              </div>
            </form>
          </Window>
        </section>

        <Separator orientation="vertical" />

        <aside className="chat-inspector">
          <Card>
            <div className="subhead">
              <h2>Request settings</h2>
            </div>
            <div className="settings-row">
              <div>
                <div className="label">Stream response</div>
              </div>
              <div>
                <Switch
                  aria-label="Stream response"
                  checked={stream}
                  disabled={busy}
                  onCheckedChange={setStream}
                />
              </div>
            </div>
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
              <p className="help" style={{ marginTop: 8 }}>
                Each request sends the current prompt. Context length and output
                limits are configured by the runtime.
              </p>
              <code className="break-anywhere">POST /v1/chat/completions</code>
            </details>
          </Card>
        </aside>
      </div>
    </>
  );
}
