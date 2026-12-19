"use client";

import Link from "next/link";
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

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";
export interface Connection {
  id: string;
  name: string;
  workspace_id: string;
  workspace_name: string;
  key_id: string;
  access: string;
}
interface WorkspaceContext {
  connection: Connection;
  revision: number;
  refresh: () => void;
  request: (path: string, init?: RequestInit) => Promise<Response>;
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
  const [connecting, setConnecting] = useState(false);
  const [panel, setPanel] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState("system");
  const [revision, setRevision] = useState(0);
  const [health, setHealth] = useState("Connecting");
  const [compactHeader, setCompactHeader] = useState(false);
  const mobileNav = useRef<HTMLDialogElement>(null);
  const [rename, setRename] = useState("");
  const connection =
    connections.find((item) => item.id === selected) ?? connections[0];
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
    // Remove credentials persisted by previous frontend versions; reconnect explicitly.
    localStorage.removeItem("rmm-accounts");
    localStorage.removeItem("rmm-active-account");
    const timer = setTimeout(() => {
      setCollapsed(localStorage.getItem("rmm-sidebar") === "collapsed");
      setTheme(localStorage.getItem("rmm-theme") ?? "system");
      void loadConnections();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConnections]);

  useEffect(() => {
    const onScroll = () => setCompactHeader(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
        // Revalidate connections without applying data from a previous workspace.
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
  function applyTheme(value: string) {
    setTheme(value);
    localStorage.setItem("rmm-theme", value);
    document.documentElement.dataset.theme = value;
  }
  function cycleTheme(event: { clientX: number; clientY: number }) {
    const order = ["system", "light", "dark"];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (!reduce && doc.startViewTransition) {
      const x = event.clientX;
      const y = event.clientY;
      const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const transition = doc.startViewTransition(() => applyTheme(next));
      void (transition as unknown as { ready: Promise<void> }).ready?.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 420, easing: "cubic-bezier(0.2, 0, 0, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      }).catch(() => {});
      return;
    }
    applyTheme(next);
  }
  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem("rmm-sidebar", next ? "collapsed" : "expanded");
  }
  const links = navigation.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      title={collapsed ? item.label : undefined}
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
      <label>
        Connection name
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Production"
          autoComplete="organization"
        />
      </label>
      <label>
        Workspace API key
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
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary" disabled={connecting}>
        {connecting ? "Connecting…" : "Connect workspace"}
      </button>
    </form>
  );

  return (
    <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""}`}>
      <aside className="sidebar" aria-label="Workspace navigation">
        <Link href="/" className="brand">
          <span className="brand-mark">
            <Icon name="models" size={24} />
          </span>
          <span>RouteMyModel</span>
        </Link>
        <div className="workspace-picker">
          <span className="avatar" aria-hidden="true">
            {connection?.workspace_name.slice(0, 2).toUpperCase() ?? "RM"}
          </span>
          <label>
            <span className="sr-only">Workspace connection</span>
            <select
              value={connection?.id ?? ""}
              onChange={(e) => setSelected(e.target.value)}
            >
              {!connection && <option value="">Connect workspace</option>}
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.workspace_name}
                </option>
              ))}
            </select>
            <code>{connection?.workspace_id ?? "No connection"}</code>
          </label>
        </div>
        <nav aria-label="Main navigation">{links}</nav>
        <div className="sidebar-footer">
          <a
            className="nav-action"
            href={`${API_BASE}/docs`}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="arrow" />
            <span>API documentation</span>
          </a>
          <button
            className="nav-action theme-button"
            title={`Theme: ${theme}. Click to change.`}
            aria-label={`Theme: ${theme}. Click to switch theme.`}
            onClick={(e) => cycleTheme(e)}
          >
            <Icon name="theme" />
            <span>Theme: {theme[0].toUpperCase() + theme.slice(1)}</span>
          </button>
          <button
            className="nav-action"
            title="Workspace access"
            onClick={() => setPanel(true)}
          >
            <Icon name="workspace" />
            <span>Workspace access</span>
          </button>
          {connection && (
            <button
              className="nav-action"
              title="Disconnect workspace"
              onClick={disconnect}
            >
              <Icon name="disconnect" />
              <span>Disconnect</span>
            </button>
          )}
          <button
            className="nav-action"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={toggleSidebar}
          >
            <Icon name="sidebar" />
            <span>Collapse sidebar</span>
          </button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className={`workspace-header ${compactHeader ? "compact" : ""}`}>
          <button
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            onClick={() => mobileNav.current?.showModal()}
          >
            <Icon name="menu" size={20} />
          </button>
          <div className="breadcrumbs">
            <span>{connection?.workspace_name ?? "RouteMyModel"}</span>
            <span aria-hidden="true">/</span>
            <strong>
              {navigation.find((item) => item.href === pathname)?.label ??
                "Workspace"}
            </strong>
          </div>
          <div className="header-actions">
            <span
              className={`health ${health === "Cluster ready" ? "success" : "muted"}`}
            >
              <i />
              {health}
            </span>
            <button
              className="icon-button"
              onClick={refresh}
              aria-label="Refresh workspace"
            >
              <Icon name="refresh" />
            </button>
          </div>
        </header>
        <main className="page-content">
          {!initialized ? (
            <div className="skeleton" aria-label="Loading connections" />
          ) : !connection ? (
            <section className="onboarding">
              <span className="eyebrow">WORKSPACE ACCESS</span>
              <h1>Connect your workspace</h1>
              {connectForm}
            </section>
          ) : (
            <Context.Provider
              value={{ connection, revision, refresh, request }}
            >
              <div key={connection.id}>{children}</div>
            </Context.Provider>
          )}
        </main>
      </div>
      <dialog ref={mobileNav} className="navigation-drawer">
        <button
          className="icon-button drawer-close"
          onClick={() => mobileNav.current?.close()}
          aria-label="Close navigation"
        >
          <Icon name="close" />
        </button>
        <div className="brand">RouteMyModel</div>
        <nav>{links}</nav>
        <label className="form-stack">
          Workspace
          <select
            aria-label="Mobile workspace connection"
            value={connection?.id ?? ""}
            onChange={(e) => {
              setSelected(e.target.value);
              mobileNav.current?.close();
            }}
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button className="nav-action theme-button" onClick={(e) => cycleTheme(e)} aria-label={`Theme: ${theme}. Click to switch theme.`}>
          <Icon name="theme" />
          <span>Theme: {theme[0].toUpperCase() + theme.slice(1)}</span>
        </button>
        <button
          onClick={() => {
            mobileNav.current?.close();
            setPanel(true);
          }}
        >
          Workspace access
        </button>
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
            <section className="panel-section">
              <h2>{connection.workspace_name}</h2>
              <code>{connection.workspace_id}</code>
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
              <label>
                Connection name
                <input
                  value={rename}
                  onChange={(e) => setRename(e.target.value)}
                  placeholder={connection.name}
                  required
                  maxLength={80}
                />
              </label>
              <button disabled={!rename.trim()}>Rename connection</button>
            </form>
          )}
          <h2>Connect workspace</h2>
          {connectForm}
        </Drawer>
      )}
    </div>
  );
}
