"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Copy, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useResource, type Model } from "../data";
import { responseData, useWorkspace } from "../WorkspaceShell";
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
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Inference
          </p>
          <h1 className="text-3xl font-bold tracking-tight">Playground</h1>
          <p className="text-sm text-muted-foreground">
            Test inference in {connection.workspace_name}.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="flex min-h-[calc(100vh-18rem)] flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 min-w-64 flex-1 max-w-sm">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground shrink-0">
                Model
              </Label>
              <div className="flex-1">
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
            </div>
            <span className="text-xs text-muted-foreground" role="status">
              {status}
            </span>
          </div>

          <div
            className="flex flex-1 flex-col gap-4"
            aria-live="polite"
            aria-busy={busy}
          >
            {!turns.length && (
              <Card className="flex flex-1 flex-col items-center justify-center gap-3 border-dashed py-12 text-center">
                <div className="h-24 w-36 overflow-hidden rounded-lg border">
                  <ModelArtwork seed="playground" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">Send a prompt</h2>
                  <p className="text-sm text-muted-foreground">
                    Select an available model to test its response.
                  </p>
                </div>
              </Card>
            )}
            {turns.map((turn, index) => (
              <Fragment key={index}>
                <article className="ml-auto flex max-w-[85%] flex-col items-end gap-1">
                  <div className="rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground whitespace-pre-wrap break-words">
                    {turn.prompt}
                  </div>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    YOU
                  </span>
                </article>
                <article className="mr-auto flex max-w-[85%] flex-col items-start gap-1">
                  <Card className="rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm whitespace-pre-wrap break-words">
                    {turn.response ? (
                      turn.response
                    ) : busy && index === turns.length - 1 ? (
                      <span className="inline-flex items-center gap-2 text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        <span>Waiting for response…</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        No response received.
                      </span>
                    )}
                  </Card>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span>{modelId || "MODEL"}</span>
                    {turn.response && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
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
                        <Copy className="size-3" />
                        Copy
                      </Button>
                    )}
                  </div>
                </article>
              </Fragment>
            ))}
          </div>

          {(error || models.error) && (
            <Alert variant="destructive">
              <AlertDescription>{error || models.error}</AlertDescription>
            </Alert>
          )}

          <Card className="sticky bottom-4 p-3">
            <form
              className="space-y-3"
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
              <div className="flex flex-wrap items-center justify-end gap-2">
                {turns.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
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
                  <Button type="submit" disabled={!modelId || !prompt.trim()}>
                    Send prompt
                    <ArrowUpRight className="size-4" />
                  </Button>
                )}
              </div>
            </form>
          </Card>
        </section>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Request settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="stream-toggle" className="text-sm font-normal">
                  Stream response
                </Label>
                <Switch
                  id="stream-toggle"
                  checked={stream}
                  disabled={busy}
                  onCheckedChange={setStream}
                />
              </div>
              <dl className="divide-y text-sm">
                <div className="flex justify-between gap-2 py-2.5">
                  <dt className="text-muted-foreground">Model</dt>
                  <dd className="font-mono text-xs truncate">
                    {modelId || "Not selected"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 py-2.5">
                  <dt className="text-muted-foreground">Workspace</dt>
                  <dd className="truncate">{connection.workspace_name}</dd>
                </div>
              </dl>
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer font-medium text-foreground">
                  Request details
                </summary>
                <p className="mt-2">
                  Each request sends the current prompt. Context length and
                  output limits are configured by the runtime.
                </p>
                <code className="mt-1 block font-mono break-all">
                  POST /v1/chat/completions
                </code>
              </details>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
