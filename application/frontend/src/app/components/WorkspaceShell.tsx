"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "./Icon";
import type { IconName } from "./Icon";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

interface UndoModel {
  id: string;
  provider: string;
  is_public: boolean;
  apiKey: string;
}

interface WorkspaceAccount {
  label: string;
  apiKey: string;
  keyId?: string;
}

const demoAccounts: WorkspaceAccount[] = [
  { label: "Demo A · ws-alpha", apiKey: "rmm_ws_alpha_key" },
  { label: "Demo B · ws-beta", apiKey: "rmm_ws_beta_key" },
];

const WorkspaceKeyContext = createContext<
  {
    apiKey: string;
    selectAccount: (apiKey: string) => void;
    accounts: WorkspaceAccount[];
    addAccount: (label: string, apiKey: string, keyId?: string) => void;
    removeAccount: (apiKey: string) => void;
    workspaceRevision: number;
    addUndoModel: (model: Omit<UndoModel, "apiKey">, apiKey: string) => void;
  } | null
>(null);

const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Overview", icon: "overview" },
  { href: "/models", label: "Models", icon: "models" },
  { href: "/playground", label: "Playground", icon: "playground" },
  { href: "/usage", label: "Usage", icon: "usage" },
  { href: "/keys", label: "API keys", icon: "keys" },
];

export function useWorkspaceKey() {
  const workspace = useContext(WorkspaceKeyContext);
  if (!workspace) throw new Error("useWorkspaceKey must be used within WorkspaceShell");
  return workspace;
}

export default function WorkspaceShell({ children }: { children: ReactNode }) {
  const [apiKey, setApiKey] = useState("rmm_ws_alpha_key");
  const [accounts, setAccounts] = useState(demoAccounts);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const [undoModels, setUndoModels] = useState<UndoModel[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const undoTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pathname = usePathname();

  useEffect(() => {
    const light = localStorage.getItem("rmm-theme") === "light";
    document.documentElement.dataset.theme = light ? "light" : "dark";
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("rmm-accounts");
    const activeKey = localStorage.getItem("rmm-active-account");
    if (!saved) {
      if (activeKey === demoAccounts[1].apiKey) setTimeout(() => setApiKey(activeKey), 0);
      return;
    }
    try {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        const custom = parsed.filter((item): item is WorkspaceAccount =>
          item && typeof item.label === "string" && typeof item.apiKey === "string" && item.label.trim() && item.apiKey.trim()
        );
        setTimeout(() => {
          setAccounts([...demoAccounts, ...custom]);
          if (activeKey && [...demoAccounts, ...custom].some((account) => account.apiKey === activeKey)) setApiKey(activeKey);
        }, 0);
      }
    } catch {
      localStorage.removeItem("rmm-accounts");
    }
  }, []);

  const addAccount = (label: string, key: string, keyId?: string) => {
    const account = { label: label.trim(), apiKey: key.trim(), keyId };
    if (!account.label || !account.apiKey) return;
    const custom = [...accounts.filter((item) => !demoAccounts.some((demo) => demo.apiKey === item.apiKey) && item.apiKey !== account.apiKey), account];
    localStorage.setItem("rmm-accounts", JSON.stringify(custom));
    localStorage.setItem("rmm-active-account", account.apiKey);
    setAccounts([...demoAccounts, ...custom]);
    setApiKey(account.apiKey);
  };

  const selectAccount = (key: string) => {
    setApiKey(key);
    localStorage.setItem("rmm-active-account", key);
  };

  const removeAccount = (key: string) => {
    const custom = accounts.filter((item) => !demoAccounts.some((demo) => demo.apiKey === item.apiKey) && item.apiKey !== key);
    localStorage.setItem("rmm-accounts", JSON.stringify(custom));
    setAccounts([...demoAccounts, ...custom]);
    if (apiKey === key) selectAccount(demoAccounts[0].apiKey);
  };

  const toggleTheme = () => {
    const light = document.documentElement.dataset.theme !== "light";
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.setItem("rmm-theme", light ? "light" : "dark");
  };

  const addUndoModel = useCallback((model: Omit<UndoModel, "apiKey">, key: string) => {
    const item = { ...model, apiKey: key };
    const previousTimer = undoTimers.current.get(model.id);
    if (previousTimer) clearTimeout(previousTimer);
    setUndoModels((current) => [...current.filter((entry) => entry.id !== model.id), item]);
    undoTimers.current.set(model.id, setTimeout(() => {
      setUndoModels((current) => current.filter((entry) => entry.id !== model.id));
      undoTimers.current.delete(model.id);
    }, 5000));
  }, []);

  useEffect(() => () => {
    undoTimers.current.forEach((timer) => clearTimeout(timer));
  }, []);

  const undoDelete = async (model: UndoModel) => {
    clearTimeout(undoTimers.current.get(model.id));
    undoTimers.current.delete(model.id);
    setRestoringId(model.id);
    setUndoError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/models`, {
        method: "POST",
        headers: { Authorization: `Bearer ${model.apiKey.trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: model.id, provider: model.provider, is_public: model.is_public }),
      });
      if (!res.ok) throw new Error(`Restore HTTP ${res.status}: ${await res.text()}`);
      setUndoModels((current) => current.filter((item) => item.id !== model.id));
      setWorkspaceRevision((current) => current + 1);
    } catch (err) {
      setUndoError(err instanceof Error ? err.message : "Failed to restore model");
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <WorkspaceKeyContext.Provider value={{ apiKey, selectAccount, accounts, addAccount, removeAccount, workspaceRevision, addUndoModel }}>
      <header className="sticky top-0 z-20 border-b border-zinc-800 bg-[#0d1117]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-3 md:px-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded text-sm font-semibold tracking-tight text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300"><Icon name="models" size={18} /></span>
            <span>RouteMyModel<span className="ml-2 hidden text-xs font-medium uppercase tracking-wider text-zinc-500 lg:inline">Control plane</span></span>
          </Link>
          <nav aria-label="Main navigation" className="flex max-w-full gap-1 overflow-x-auto">
            {navigation.map(({ href, label, icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${active ? "bg-emerald-500/15 text-emerald-200" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"}`}
                >
                  <Icon name={icon} size={15} />
                  {label}
                </Link>
              );
            })}
          </nav>
          <button type="button" onClick={toggleTheme} aria-label="Toggle light and dark theme" className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:bg-zinc-900">
            <Icon name="theme" size={15} />
            <span className="hidden sm:inline">Theme</span>
          </button>
        </div>
      </header>
      {children}
      {undoModels.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex max-h-[50svh] w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 overflow-y-auto" aria-live="polite">
          {undoError && <div role="alert" className="rounded-lg border border-rose-700/60 bg-rose-950 px-4 py-3 text-xs text-rose-200">{undoError}</div>}
          {undoModels.map((model) => (
            <div key={model.id} role="status" className="toast-enter rounded-lg border border-emerald-700/60 bg-emerald-950 px-4 py-3 text-sm text-emerald-100 shadow-lg shadow-emerald-950/40">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-all">Deleted model <code>{model.id}</code></span>
                <button
                  type="button"
                  onClick={() => void undoDelete(model)}
                  disabled={restoringId !== null}
                  aria-label={`Undo deletion of ${model.id}`}
                  className="shrink-0 rounded px-2 py-1 font-medium text-emerald-200 underline underline-offset-2 hover:text-white disabled:opacity-50"
                >
                  {restoringId === model.id ? "Restoring…" : "Undo"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </WorkspaceKeyContext.Provider>
  );
}
