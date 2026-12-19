"use client";

import { useState } from "react";
import {
  Select as ShadcnSelect,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type Option = { value: string; label: string };

const EMPTY_SENTINEL = "__rmm_empty__";

function encodeVal(val: string): string {
  return val === "" ? EMPTY_SENTINEL : val;
}

function decodeVal(val: string | null): string {
  if (val == null || val === EMPTY_SENTINEL) return "";
  return val;
}

export default function Select({
  value,
  onChange,
  options,
  label,
  disabled,
  className,
  name,
  defaultValue,
}: {
  value?: string;
  onChange?: (value: string) => void;
  options: Option[];
  label: string;
  disabled?: boolean;
  className?: string;
  name?: string;
  defaultValue?: string;
}) {
  const [internal, setInternal] = useState(
    defaultValue ?? options[0]?.value ?? "",
  );
  const current = value !== undefined ? value : internal;
  const selected = options.find((o) => o.value === current);

  return (
    <div className={className}>
      {name ? <input type="hidden" name={name} value={current} /> : null}
      <ShadcnSelect
        value={encodeVal(current)}
        disabled={disabled}
        onValueChange={(next) => {
          const decoded = decodeVal(next);
          if (value === undefined) setInternal(decoded);
          onChange?.(decoded);
        }}
      >
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue placeholder={selected?.label ?? label}>
            {selected?.label ?? label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value + o.label} value={encodeVal(o.value)}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </ShadcnSelect>
    </div>
  );
}
