"use client";
import { useEffect, useId, useRef, useState } from "react";
import Icon from "./Icon";

export type Option = { value: string; label: string };
export default function Select({ value, onChange, options, label, disabled, className, name, defaultValue }: {
  value?: string; onChange?: (value: string) => void; options: Option[]; label: string; disabled?: boolean; className?: string; name?: string; defaultValue?: string;
}) {
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState(defaultValue ?? options[0]?.value ?? "");
  const ref = useRef<HTMLDivElement>(null);
  const hiddenRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const current = value !== undefined ? value : internal;
  const selected = options.find((o) => o.value === current) ?? options[0];
  function setValue(v: string) {
    if (value === undefined) setInternal(v);
    onChange?.(v);
    if (hiddenRef.current) {
      hiddenRef.current.value = v;
      hiddenRef.current.dispatchEvent(new Event("input", { bubbles: true }));
      hiddenRef.current.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);
  function move(dir: 1 | -1) {
    const i = Math.max(0, options.findIndex((o) => o.value === current));
    const next = Math.min(options.length - 1, Math.max(0, i + dir));
    setValue(options[next].value);
  }
  return (
    <div ref={ref} className={`select ${open ? "open" : ""} ${className ?? ""}`}>
      {name ? <input ref={hiddenRef} type="hidden" name={name} value={current} /> : null}
      <button type="button" id={id} className="select-trigger" aria-haspopup="listbox" aria-expanded={open} aria-label={label} disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); move(1); }
          if (e.key === "ArrowUp") { e.preventDefault(); setOpen(true); move(-1); }
        }}>
        <span className="select-value">{selected?.label ?? label}</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="select-caret"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      {open && (
        <div className="select-menu" role="listbox" aria-labelledby={id}>
          {options.map((o) => (
            <button type="button" role="option" aria-selected={o.value === current} key={o.value + o.label}
              className={`select-option ${o.value === current ? "selected" : ""}`}
              onClick={() => { setValue(o.value); setOpen(false); }}>
              <span>{o.label}</span>
              {o.value === current && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
