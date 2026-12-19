"use client";

import Link from "next/link";
import WorkspaceAvatar from "./WorkspaceAvatar";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Icon, { type IconName } from "./Icon";
import Drawer from "./Drawer";
import Select from "./Select";

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

export interface Connection {
  id: string;
  name: string;
  workspace_id: string;
  workspace_name: string;
  key_id: string;
  access: string;
}

type Theme = "light" | "dark";

interface WorkspaceContext {
  connection: Connection;
  revision: number;
  refresh: () => void;
  request: (path: string, init?: RequestInit) => Promise<Response>;
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const Context = createContext<WorkspaceContext | null>(null);

export function useWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error("Workspace connection is required");
  return context;
}

export async function responseData<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === "string"
        ? body.detail
        : `Request failed (${response.status}). Try again.`,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const navigation: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Overview", icon: "overview" },
  { href: "/models", label: "Models", icon: "models" },
  { href: "/playground", label: "Playground", icon: "playground" },
  { href: "/usage", label: "Usage", icon: "usage" },
  { href: "/keys", label: "API keys", icon: "keys" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export default function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selected, setSelected] = useState("");
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState("");
  const [bootstrapError, setBootstrapError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [createdKey, setCreatedKey] = useState("");
  const [pendingConnection, setPendingConnection] = useState("");
  const [copied, setCopied] = useState(false);
  const [panel, setPanel] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [theme, setThemeState] = useState<Theme>("light");
  const [revision, setRevision] = useState(0);
  const [health, setHealth] = useState("Connecting");
  const [rename, setRename] = useState("");
  const mobileNav = useRef<HTMLDialogElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const navRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const underlineRef = useRef<HTMLSpanElement>(null);
  const connection =
    connections.find((item) => item.id === selected) ?? connections[0];
  useEffect(() => {
    mobileNav.current?.close();
  }, [pathname, connection?.id]);
  useEffect(() => {
    const change = (event: Event) => {
      const detail = (event as CustomEvent<{ theme: Theme; x: number; y: number }>).detail;
      cycleTheme({ clientX: detail.x, clientY: detail.y }, detail.theme);
    };
    window.addEventListener("rmm-theme", change);
    return () => window.removeEventListener("rmm-theme", change);
  });
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const close = () => { if (media.matches) mobileNav.current?.close(); };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  const loadConnections = useCallback(async () => {
    try {
      const items = await responseData<Connection[]>(
        await fetch(`${API_BASE}/v1/session`, {
          credentials: "include",
          cache: "no-store",
        }),
      );
      setConnections(items);
      setError("");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to retrieve workspace connections",
      );
    } finally {
      setInitialized(true);
    }
  }, []);

  useEffect(() => {
    localStorage.removeItem("rmm-accounts");
    localStorage.removeItem("rmm-active-account");
    localStorage.removeItem("rmm-sidebar");
    const timer = setTimeout(() => {
      const stored = localStorage.getItem("rmm-theme");
      const next: Theme =
        stored === "dark" || stored === "light"
          ? stored
          : window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
      setThemeState(next);
      document.documentElement.dataset.theme = next;
      void loadConnections();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConnections]);

  useEffect(() => {
    const active = navRefs.current[pathname];
    const underline = underlineRef.current;
    if (!active || !underline) return;
    const parent = active.parentElement;
    if (!parent) return;
    const place = () => {
      const box = active.getBoundingClientRect();
      const host = parent.getBoundingClientRect();
      underline.style.width = `${box.width}px`;
      underline.style.transform = `translateX(${box.left - host.left}px)`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [pathname, initialized]);

  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!accountRef.current?.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [accountOpen]);

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch(`${API_BASE}/ready`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = await response.json();
        setHealth(
          response.ok && data.status === "ready"
            ? "Cluster ready"
            : response.status === 503
              ? "Degraded"
              : "Status unavailable",
        );
      } catch {
        if (!controller.signal.aborted) setHealth("Offline");
      }
    }
    void check();
    const timer = setInterval(check, 30000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [revision]);

  const request = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set("X-RMM-Connection", connection?.id ?? "");
      headers.set("X-RMM-CSRF", "1");
      if (typeof init.body === "string")
        headers.set("Content-Type", "application/json");
      let response: Response;
      try {
        response = await fetch(`${API_BASE}/v1${path}`, {
          ...init,
          headers,
          credentials: "include",
          cache: "no-store",
        });
      } catch (error) {
        if (init.signal?.aborted) throw error;
        throw new Error(
          "Server unreachable. Check your connection and try again.",
        );
      }
      if (response.status === 401) {
        void loadConnections();
      }
      return response;
    },
    [connection?.id, loadConnections],
  );

  async function connect(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (connecting) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setConnecting(true);
    setError("");
    try {
      const result = await responseData<{ id: string }>(
        await fetch(`${API_BASE}/v1/session`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-RMM-CSRF": "1" },
          body: JSON.stringify({
            name: values.get("name"),
            api_key: values.get("key"),
          }),
        }),
      );
      form.reset();
      await loadConnections();
      setSelected(result.id);
      setPanel(false);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to connect to the server",
      );
    } finally {
      setConnecting(false);
    }
  }

  async function bootstrapWorkspace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bootstrapping) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setBootstrapping(true);
    setBootstrapError("");
    try {
      const result = await responseData<{ id: string; api_key: string }>(
        await fetch(`${API_BASE}/v1/session/bootstrap`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", "X-RMM-CSRF": "1" },
          body: JSON.stringify({
            connection_name: values.get("connection_name"),
            workspace_name: values.get("workspace_name"),
          }),
        }),
      );
      form.reset();
      setCreatedKey(result.api_key);
      setCopied(false);
      setPendingConnection(result.id);
      await loadConnections();
    } catch (error) {
      setBootstrapError(
        error instanceof Error
          ? error.message
          : "Unable to create a workspace API key",
      );
    } finally {
      setBootstrapping(false);
    }
  }

  async function disconnect() {
    if (!connection) return;
    try {
      await responseData(
        await request(`/session/${connection.id}`, { method: "DELETE" }),
      );
      await loadConnections();
    } catch (error) {
      setError(String(error));
    }
  }

  function applyTheme(value: Theme) {
    setThemeState(value);
    localStorage.setItem("rmm-theme", value);
    document.documentElement.dataset.theme = value;
  }

  function cycleTheme(event: { clientX: number; clientY: number }, requested?: Theme) {
    const next: Theme = requested ?? (theme === "dark" ? "light" : "dark");
    if (next === theme) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (!reduce && doc.startViewTransition) {
      const x = event.clientX;
      const y = event.clientY;
      document.documentElement.style.setProperty("--ink-x", `${x}px`);
      document.documentElement.style.setProperty("--ink-y", `${y}px`);
      const end = Math.hypot(
        Math.max(x, innerWidth - x),
        Math.max(y, innerHeight - y),
      );
      const transition = doc.startViewTransition(() => applyTheme(next));
      void end;
      return;
    }
    applyTheme(next);
    applyTheme(next);
  }

  const navLinks = navigation.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      ref={(node) => {
        navRefs.current[item.href] = node;
      }}
      onClick={() => mobileNav.current?.close()}
      aria-current={pathname === item.href ? "page" : undefined}
    >
      {item.label}
    </Link>
  ));

  const mobileLinks = navigation.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      onClick={() => mobileNav.current?.close()}
      aria-current={pathname === item.href ? "page" : undefined}
    >
      <Icon name={item.icon} size={18} />
      <span>{item.label}</span>
    </Link>
  ));

  const connectForm = (
    <form onSubmit={connect} className="form-stack">
      <p className="muted">
        Connect with a workspace API key. This is a workspace connection, not a
        personal user account.
      </p>
      <label className="field">
        <span>Connection name</span>
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Production"
          autoComplete="organization"
        />
      </label>
      <label className="field">
        <span>Workspace API key</span>
        <input
          name="key"
          type="password"
          required
          autoComplete="off"
          placeholder="rmm_…"
          spellCheck={false}
        />
      </label>
      <p className="help">
        The key is verified by the server. Your browser receives an HttpOnly
        session cookie; the secret is not saved in browser storage.
      </p>
      {error && !createdKey && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary" disabled={connecting}>
        {connecting ? "Connecting…" : "Connect workspace"}
      </button>
    </form>
  );

  const bootstrapForm = (
    <form onSubmit={bootstrapWorkspace} className="form-stack">
      <p className="muted">
        No key yet? Create a workspace and generate its first API key. Save the
        key before closing.
      </p>
      <label className="field">
        <span>Workspace name</span>
        <input
          name="workspace_name"
          required
          maxLength={128}
          placeholder="My Workspace"
          autoComplete="organization"
        />
      </label>
      <label className="field">
        <span>Connection name</span>
        <input
          name="connection_name"
          required
          maxLength={80}
          placeholder="This browser"
        />
      </label>
      <p className="help">
        Format: workspace name (1–128 chars), connection name (1–80 chars). The
        generated key starts with <code>rmm_</code> and is shown once.
      </p>
      {bootstrapError && (
        <p role="alert" className="error">
          {bootstrapError}
        </p>
      )}
      <button className="primary" disabled={bootstrapping}>
        {bootstrapping ? "Creating key…" : "Create workspace and API key"}
      </button>
    </form>
  );

  const keyReveal = (
    <div className="form-stack">
      <p className="notice" role="status">
        <span>
          Workspace created. Save this API key now — it is shown only once.
        </span>
      </p>
      <label className="field">
        <span>New API key</span>
        <input
          readOnly
          value={createdKey}
          className="mono"
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div className="composer-actions">
        <button
          className="primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(createdKey);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied" : "Copy API key"}
        </button>
        <button
          onClick={() => {
            setSelected(pendingConnection);
            setCreatedKey("");
            setCopied(false);
            setPendingConnection("");
          }}
        >
          I saved the key
        </button>
      </div>
      <p className="help">
        Use this key to connect from another browser or service. You can create
        more keys from the API keys page.
      </p>
    </div>
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link href="/" className="brand" aria-label="RouteMyModel home">
          <span className="brand-mark">
            <Icon name="models" size={22} />
          </span>
          <span className="brand-word">RouteMyModel</span>
        </Link>
        {initialized && connection && <nav className="main-nav" aria-label="Main navigation">
          {navLinks}
          <span className="nav-underline" ref={underlineRef} aria-hidden="true" />
        </nav>}
        <div className="header-right" ref={accountRef}>
          {initialized && connection && <span
            className={`health ${health === "Cluster ready" ? "ok" : "bad"}`}
          >
            <i />
            <span className="hide-medium">{health}</span>
          </span>}
          {initialized && connection && <button
            className="icon-button"
            onClick={refresh}
            aria-label="Refresh workspace"
            title="Refresh workspace"
          >
            <Icon name="refresh" />
          </button>}
          <button
            className="icon-button"
            title={`Theme: ${theme}. Click to change.`}
            aria-label={`Theme: ${theme}. Click to switch theme.`}
            onClick={(event) => cycleTheme(event)}
          >
            <Icon name="theme" />
          </button>
          {initialized && connection && <div className="account-wrap">
            <button
              className="avatar"
              aria-label="Account menu"
              aria-expanded={accountOpen}
              onClick={() => setAccountOpen((open) => !open)}
            >
              <WorkspaceAvatar workspaceId={connection.workspace_id} workspaceName={connection.workspace_name} />
            </button>
            {accountOpen && (
              <div className="account-menu" role="menu">
                <div className="panel-body">
                  <strong>{connection?.workspace_name ?? "No workspace"}</strong>
                  <p className="help mono">
                    {connection?.workspace_id ?? "Not connected"}
                  </p>
                </div>
                <div className="menu-sep" />
                <Link href="/keys" role="menuitem" onClick={() => setAccountOpen(false)}>
                  Manage API keys
                </Link>
                <a
                  href={`${API_BASE}/docs`}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  onClick={() => setAccountOpen(false)}
                >
                  API documentation
                </a>
                <button
                  role="menuitem"
                  title={`Theme: ${theme}. Click to change.`}
                  aria-label={`Theme: ${theme}. Click to switch theme.`}
                  onClick={(event) => {
                    setAccountOpen(false);
                    cycleTheme(event);
                  }}
                >
                  <Icon name="theme" size={16} />
                  Theme: {theme[0].toUpperCase() + theme.slice(1)}
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    setAccountOpen(false);
                    setPanel(true);
                  }}
                >
                  <Icon name="workspace" size={16} />
                  Workspace access
                </button>
                {connection && (
                  <>
                    <div className="menu-sep" />
                    <button
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        void disconnect();
                      }}
                    >
                      <Icon name="disconnect" size={16} />
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            )}
          </div>}
          <button
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            onClick={() => mobileNav.current?.showModal()}
          >
            <Icon name="menu" size={20} />
          </button>
        </div>
      </header>

      <main className="page-wrap">
        {!initialized ? (
          <div className="skeleton" aria-label="Loading connections" />
        ) : !connection ? (
          <section className="onboarding">
            <span className="eyebrow">WORKSPACE ACCESS</span>
            <h1>Connect your workspace</h1>
            {createdKey ? (
              keyReveal
            ) : (
              <>
                {connectForm}
                <details className="panel-section">
                  <summary>Create a new workspace API key</summary>
                  {bootstrapForm}
                </details>
              </>
            )}
          </section>
        ) : (
          <Context.Provider
            value={{ connection, revision, refresh, request, theme, setTheme: applyTheme }}
          >
            <div key={connection.id}>
              <div className="workspace-line">
                <Select
                  label="Workspace connection"
                  value={connection.id}
                  onChange={(value) => setSelected(value)}
                  options={connections.map((item) => ({
                    value: item.id,
                    label: `${item.name} · ${item.workspace_name}`,
                  }))}
                />
              </div>
              <div className="route-enter">{children}</div>
            </div>
          </Context.Provider>
        )}
      </main>

      <dialog ref={mobileNav} className="mobile-nav">
        <header>
          <span className="brand-word">RouteMyModel</span>
          <button
            className="icon-button"
            onClick={() => mobileNav.current?.close()}
            aria-label="Close navigation"
          >
            <Icon name="close" />
          </button>
        </header>
        <nav aria-label="Mobile navigation">{mobileLinks}</nav>
        <div className="form-stack">
          <span className="field-label">Workspace connection</span>
          <Select
            label="Mobile workspace connection"
            value={connection?.id ?? ""}
            onChange={(value) => {
              setSelected(value);
              mobileNav.current?.close();
            }}
            options={connections.map((item) => ({
              value: item.id,
              label: item.name,
            }))}
          />
        </div>
        <button
          onClick={(event) => cycleTheme(event)}
          aria-label={`Theme: ${theme}. Click to switch theme.`}
        >
          <Icon name="theme" />
          Theme: {theme[0].toUpperCase() + theme.slice(1)}
        </button>
        <a
          href={`${API_BASE}/docs`}
          target="_blank"
          rel="noreferrer"
          onClick={() => mobileNav.current?.close()}
        >
          <Icon name="arrow" />
          API documentation
        </a>
        <button
          onClick={() => {
            mobileNav.current?.close();
            setPanel(true);
          }}
        >
          <Icon name="workspace" />
          Workspace access
        </button>
        {connection && (
          <button
            onClick={() => {
              mobileNav.current?.close();
              void disconnect();
            }}
          >
            <Icon name="disconnect" />
            Disconnect
          </button>
        )}
      </dialog>

      {panel && (
        <Drawer
          title="Workspace access"
          onClose={() => {
            setPanel(false);
            setError("");
          }}
        >
          {connection && (
            <section>
              <h2>{connection.workspace_name}</h2>
              <p className="help mono">{connection.workspace_id}</p>
              <p className="muted">{connection.access}</p>
              <Link href="/keys" onClick={() => setPanel(false)}>
                Manage API keys →
              </Link>
            </section>
          )}
          {connection && (
            <form
              className="form-stack panel-section"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await responseData(
                    await request(`/session/${connection.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({ name: rename.trim() }),
                    }),
                  );
                  await loadConnections();
                  setRename("");
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <label className="field">
                <span>Connection name</span>
                <input
                  value={rename}
                  onChange={(event) => setRename(event.target.value)}
                  placeholder={connection.name}
                  required
                  maxLength={80}
                />
              </label>
              <button disabled={!rename.trim()}>Rename connection</button>
            </form>
          )}
          <div className="panel-section">
            <h2>Connect workspace</h2>
            {connectForm}
          </div>
          <details className="panel-section">
            <summary>Create a new workspace API key</summary>
            {bootstrapForm}
          </details>
          {createdKey && <div className="panel-section">{keyReveal}</div>}
        </Drawer>
      )}
    </div>
  );
}
