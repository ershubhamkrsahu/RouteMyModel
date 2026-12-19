"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
} from "@bruceblay/materia-ui";
import Drawer from "./Drawer";

export default function ConfirmDelete({
  title,
  children,
  onClose,
  action,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  action: () => Promise<void>;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [holding, setHolding] = useState(false);
  const [alternative, setAlternative] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Deletion failed. Try again.");
      setBusy(false);
      cancel();
    }
  }

  function start() {
    if (busy || timer.current) return;
    setHolding(true);
    timer.current = setTimeout(() => void submit(), 1200);
  }

  return (
    <Drawer
      title={title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="form-stack">
        {children}
        <Alert variant="destructive">
          <AlertDescription>
            This action permanently deletes the selected data. It cannot be
            undone.
          </AlertDescription>
        </Alert>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {alternative ? (
          <>
            <Checkbox
              checked={acknowledged}
              onCheckedChange={(checked) => setAcknowledged(checked)}
            >
              I understand this deletion is permanent.
            </Checkbox>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || !acknowledged}
              onClick={() => void submit()}
            >
              {busy ? "Deleting…" : "Delete permanently"}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="destructive"
            className={`hold-track ${holding ? "holding" : ""}`}
            disabled={busy}
            onPointerDown={start}
            onPointerUp={cancel}
            onPointerLeave={cancel}
            onPointerCancel={cancel}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                e.preventDefault();
                start();
              }
            }}
            onKeyUp={cancel}
            onBlur={cancel}
          >
            <span className="hold-fill" aria-hidden="true" />
            <span>{busy ? "Deleting…" : "Hold to delete"}</span>
          </Button>
        )}
        <button
          type="button"
          className="text-button"
          onClick={() => {
            cancel();
            setAlternative(!alternative);
          }}
        >
          {alternative
            ? "Use hold confirmation"
            : "Use accessible click confirmation"}
        </button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Drawer>
  );
}
