"use client";
import { useCallback, useEffect, useState } from "react";
import { responseData, useWorkspace } from "./WorkspaceShell";
export interface Model { id: string; owner_workspace_id: string; provider: string; is_public: boolean; status: string; created_at: string; cleanup_error?: string }
export interface Artifact { key: string; filename: string; status: string; size_bytes: number; last_modified: string }
export interface Usage { id: string; model_id: string; provider: string; stream: boolean; status_code: number; latency_ms: number; created_at: string }
export interface ApiKey { id: string; name: string; suffix: string; is_active: boolean; created_at: string; last_used_at: string | null; expires_at: string | null }
export function useResource<T>(path: string | null, initial: T) {
  const { request, revision } = useWorkspace();
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [localRevision, setLocalRevision] = useState(0);
  const reload = useCallback(() => setLocalRevision((v) => v + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    request(path, { signal: controller.signal }).then(responseData<T>).then((next) => {
      if (!controller.signal.aborted) { setData(next); setError(""); }
    }).catch((e) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, request, revision, localRevision]);
  return { data, loading, error, reload };
}
export function bytes(value: number) { return value >= 1073741824 ? `${(value / 1073741824).toFixed(2)} GB` : value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : value >= 1024 ? `${(value / 1024).toFixed(1)} KB` : `${value} B`; }
export function middle(value: string) { return value.length > 42 ? `${value.slice(0, 19)}…${value.slice(-22)}` : value; }
export function date(value: string | null) { return value ? new Date(value).toLocaleString() : "Never"; }
