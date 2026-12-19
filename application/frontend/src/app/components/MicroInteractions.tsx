"use client";

import { useEffect, useRef, useState } from "react";

interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export function MagneticButton({ children, className = "", ...props }: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = ref.current;
    if (!el || props.disabled) return;
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    setOffset({ x: dx * 0.18, y: dy * 0.18 });
  };

  const handleMouseLeave = () => setOffset({ x: 0, y: 0 });

  return (
    <button
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
        transition: offset.x === 0 && offset.y === 0 ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)" : "transform 60ms linear",
      }}
      className={className}
      {...props}
    >
      <span
        className="inline-block"
        style={{
          transform: `translate3d(${offset.x * 0.45}px, ${offset.y * 0.45}px, 0)`,
          transition: offset.x === 0 && offset.y === 0 ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)" : "transform 60ms linear",
        }}
      >
        {children}
      </span>
    </button>
  );
}

interface SquashToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

export function SquashToggle({ checked, onChange, label }: SquashToggleProps) {
  const [squashing, setSquashing] = useState(false);

  const toggle = () => {
    setSquashing(true);
    onChange(!checked);
    setTimeout(() => setSquashing(false), 220);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={toggle}
      className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none"
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 ${
          checked
            ? "bg-emerald-500/30 border-emerald-500/60"
            : "bg-zinc-900 border-zinc-700"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
            checked ? "translate-x-4.5 bg-emerald-400" : "translate-x-0.5 bg-zinc-400"
          } ${squashing ? "scale-x-135 scale-y-85" : "scale-x-100 scale-y-100"}`}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

interface HoldToDeleteButtonProps {
  onConfirm: () => void;
  holdMs?: number;
}

export function HoldToDeleteButton({ onConfirm, holdMs = 750 }: HoldToDeleteButtonProps) {
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startHold = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (holding) return;
    setHolding(true);
    timerRef.current = setTimeout(() => {
      setHolding(false);
      onConfirm();
    }, holdMs);
  };

  const cancelHold = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    setHolding(false);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <button
      type="button"
      onMouseDown={startHold}
      onMouseUp={cancelHold}
      onMouseLeave={cancelHold}
      onTouchStart={startHold}
      onTouchEnd={cancelHold}
      onClick={(e) => e.stopPropagation()}
      title="Hold to delete model"
      className="relative overflow-hidden rounded border border-zinc-800 hover:border-rose-500/40 px-2 py-1 text-[11px] text-zinc-400 hover:text-rose-300 transition cursor-pointer select-none"
    >
      <span
        className="absolute inset-y-0 left-0 bg-rose-500/30"
        style={{
          width: holding ? "100%" : "0%",
          transition: holding ? `width ${holdMs}ms linear` : "width 220ms ease-out",
        }}
      />
      <span className="relative z-10">{holding ? "Hold…" : "Delete"}</span>
    </button>
  );
}
