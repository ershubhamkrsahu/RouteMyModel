"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  AlertDescription,
  Badge,
  Banner,
  Button,
  Cursor,
  Drawer as MakoDrawer,
  DrawerContent,
  DrawerTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  Separator,
  Skeleton,
  SoundProvider,
  Toaster,
  Window,
  createToaster,
} from "@bruceblay/materia-ui";
import WorkspaceAvatar from "./WorkspaceAvatar";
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

export type MakoTheme =
  | "classic"
  | "mako"
  | "crimson"
  | "amethyst"
  | "midnight"
  | "gold";

export const MAKO_THEMES: {
  id: MakoTheme;
  label: string;
  corners: readonly [string, string, string, string];
}[] = [
  {
    id: "classic",
    label: "Classic Blue",
    corners: ["#0000b0", "#000080", "#000050", "#000020"],
  },
  {
    id: "mako",
    label: "Mako Green",
    corners: ["#007458", "#005442", "#003428", "#001812"],
  },
  {
    id: "crimson",
    label: "Crimson",
    corners: ["#941628", "#6e1020", "#440814", "#20040a"],
  },
  {
    id: "amethyst",
    label: "Amethyst",
    corners: ["#5c1c94", "#421270", "#280a48", "#120424"],
  },
  {
    id: "midnight",
    label: "Midnight",
    corners: ["#242636", "#181a26", "#10121c", "#06070c"],
  },
  {
    id: "gold",
    label: "Gold Saucer",
    corners: ["#8a6410", "#684a0c", "#402c06", "#1e1402"],
  },
];

const toaster = createToaster();

interface WorkspaceContext {
  connection: Connection;
  revision: number;
  refresh: () => void;
  request: (path: string, init?: RequestInit) => Promise<Response>;
  makoTheme: MakoTheme;
  setMakoTheme: (theme: MakoTheme) => void;
  soundEnabled: boolean;
  setSoundEnabled: (enabled: boolean) => void;
  notify: (title: string, description?: string) => void;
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

function isMakoTheme(value: string | null): value is MakoTheme {
  return MAKO_THEMES.some((t) => t.id === value);
}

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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [makoTheme, setMakoThemeState] = useState<MakoTheme>("classic");
  const [soundEnabled, setSoundEnabledState] = useState(true);
  const [revision, setRevision] = useState(0);
  const [health, setHealth] = useState("Connecting");
  const [rename, setRename] = useState("");

  const connection =
    connections.find((item) => item.id === selected) ?? connections[0];

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const close = () => {
      if (media.matches) setMobileNavOpen(false);
    };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  const notify = useCallback((title: string, description?: string) => {
    toaster(title, description ? { description } : undefined);
  }, []);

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
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve workspace connections",
      );
    } finally {
      setInitialized(true);
    }
  }, []);

  const applyMakoTheme = useCallback((value: MakoTheme) => {
    setMakoThemeState(value);
    try {
      localStorage.setItem("rmm-mako-theme", value);
    } catch {
      // ignore storage errors
    }
    if (value === "classic") {
      delete document.documentElement.dataset.makoTheme;
    } else {
      document.documentElement.dataset.makoTheme = value;
    }
  }, []);

  const setSoundEnabled = useCallback((enabled: boolean) => {
    setSoundEnabledState(enabled);
    try {
      localStorage.setItem("rmm-sound", enabled ? "on" : "off");
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    localStorage.removeItem("rmm-accounts");
    localStorage.removeItem("rmm-active-account");
    localStorage.removeItem("rmm-sidebar");
    const timer = setTimeout(() => {
      try {
        const storedTheme = localStorage.getItem("rmm-mako-theme");
        if (isMakoTheme(storedTheme)) {
          applyMakoTheme(storedTheme);
        }
        const storedSound = localStorage.getItem("rmm-sound");
        if (storedSound === "off") {
          setSoundEnabledState(false);
        }
      } catch {
        // ignore storage errors
      }
      void loadConnections();
    }, 0);
    return () => clearTimeout(timer);
  }, [applyMakoTheme, loadConnections]);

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
      if (typeof init.body === "string") {
        headers.set("Content-Type", "application/json");
      }
      let response: Response;
      try {
        response = await fetch(`${API_BASE}/v1${path}`, {
          ...init,
          headers,
          credentials: "include",
          cache: "no-store",
        });
      } catch (err) {
        if (init.signal?.aborted) throw err;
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
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to connect to the server",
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
    } catch (err) {
      setBootstrapError(
        err instanceof Error
          ? err.message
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
    } catch (err) {
      setError(String(err));
    }
  }

  function cycleTheme() {
    const idx = MAKO_THEMES.findIndex((t) => t.id === makoTheme);
    const next = MAKO_THEMES[(idx + 1) % MAKO_THEMES.length];
    applyMakoTheme(next.id);
    notify("Window Color", next.label);
  }

  const currentThemeLabel =
    MAKO_THEMES.find((t) => t.id === makoTheme)?.label ?? "Classic Blue";

  const navLinks = navigation.map((item) => {
    const active = pathname === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
      >
        {active && <Cursor />}
        {item.label}
      </Link>
    );
  });

  const mobileLinks = navigation.map((item) => (
    <Link
      key={item.href}
      href={item.href}
      onClick={() => setMobileNavOpen(false)}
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
        <Input
          name="name"
          required
          maxLength={80}
          placeholder="Production"
          autoComplete="organization"
        />
      </label>
      <label className="field">
        <span>Workspace API key</span>
        <Input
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
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={connecting}>
        {connecting ? "Connecting…" : "Connect workspace"}
      </Button>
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
        <Input
          name="workspace_name"
          required
          maxLength={128}
          placeholder="My Workspace"
          autoComplete="organization"
        />
      </label>
      <label className="field">
        <span>Connection name</span>
        <Input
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
        <Alert variant="destructive">
          <AlertDescription>{bootstrapError}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={bootstrapping}>
        {bootstrapping ? "Creating key…" : "Create workspace and API key"}
      </Button>
    </form>
  );

  const keyReveal = (
    <div className="form-stack">
      <Banner>
        Workspace created. Save this API key now — it is shown only once.
      </Banner>
      <label className="field">
        <span>New API key</span>
        <Input
          readOnly
          value={createdKey}
          className="mono"
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div className="composer-actions">
        <Button
          type="button"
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
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setSelected(pendingConnection);
            setCreatedKey("");
            setCopied(false);
            setPendingConnection("");
          }}
        >
          I saved the key
        </Button>
      </div>
      <p className="help">
        Use this key to connect from another browser or service. You can create
        more keys from the API keys page.
      </p>
    </div>
  );

  return (
    <SoundProvider enabled={soundEnabled} onEnabledChange={setSoundEnabled}>
      <div className="app-shell">
        <header className="app-header mako-window mako-window--compact">
          <Link href="/" className="brand" aria-label="RouteMyModel home">
            <span className="brand-mark">
              <Icon name="models" size={20} />
            </span>
            <span className="brand-word">RouteMyModel</span>
          </Link>

          {initialized && connection && (
            <nav className="main-nav" aria-label="Main navigation">
              {navLinks}
            </nav>
          )}

          <div className="header-right">
            {initialized && connection && (
              <Badge
                variant={
                  health === "Cluster ready"
                    ? "cyan"
                    : health === "Degraded"
                      ? "yellow"
                      : "destructive"
                }
                className="health-badge hide-medium"
              >
                {health}
              </Badge>
            )}
            {initialized && connection && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="icon-button"
                onClick={refresh}
                aria-label="Refresh workspace"
                title="Refresh workspace"
              >
                <Icon name="refresh" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="icon-button"
              title={`Window Color: ${currentThemeLabel}. Click to cycle.`}
              aria-label={`Window Color: ${currentThemeLabel}. Click to switch theme.`}
              onClick={cycleTheme}
            >
              <Icon name="theme" />
            </Button>

            {initialized && connection && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="avatar-btn mako-button--ghost"
                  aria-label="Account menu"
                >
                  <WorkspaceAvatar
                    workspaceId={connection.workspace_id}
                    workspaceName={connection.workspace_name}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuLabel>
                    <div>{connection.workspace_name}</div>
                    <div className="help mono">{connection.workspace_id}</div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem value="keys">
                    <Link
                      href="/keys"
                      style={{
                        textDecoration: "none",
                        display: "block",
                        width: "100%",
                      }}
                    >
                      Manage API keys
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem value="docs">
                    <a
                      href={`${API_BASE}/docs`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        textDecoration: "none",
                        display: "block",
                        width: "100%",
                      }}
                    >
                      API documentation
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem value="theme" onSelect={cycleTheme}>
                    Theme: {currentThemeLabel}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    value="access"
                    onSelect={() => setPanel(true)}
                  >
                    Workspace access
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    value="disconnect"
                    onSelect={() => void disconnect()}
                  >
                    Disconnect
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Icon name="menu" size={20} />
            </Button>
          </div>
        </header>

        <main className="page-wrap">
          {!initialized ? (
            <Skeleton height={220} aria-label="Loading connections" />
          ) : !connection ? (
            <Window className="onboarding">
              <span className="eyebrow">WORKSPACE ACCESS</span>
              <h1>Connect your workspace</h1>
              {createdKey ? (
                keyReveal
              ) : (
                <>
                  {connectForm}
                  <details className="panel-section">
                    <summary>Create a new workspace API key</summary>
                    <div style={{ marginTop: 12 }}>{bootstrapForm}</div>
                  </details>
                </>
              )}
            </Window>
          ) : (
            <Context.Provider
              value={{
                connection,
                revision,
                refresh,
                request,
                makoTheme,
                setMakoTheme: applyMakoTheme,
                soundEnabled,
                setSoundEnabled,
                notify,
              }}
            >
              <div key={connection.id}>
                <div className="workspace-line">
                  <span className="field-label">Workspace</span>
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

        <MakoDrawer
          open={mobileNavOpen}
          side="right"
          onOpenChange={setMobileNavOpen}
        >
          <DrawerContent>
            <div className="drawer-head">
              <DrawerTitle>RouteMyModel</DrawerTitle>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="icon-button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
              >
                <Icon name="close" />
              </Button>
            </div>
            {connection && (
              <nav className="mobile-nav-list" aria-label="Mobile navigation">
                {mobileLinks}
              </nav>
            )}
            <div className="nav-group">
              {connection && (
                <div className="form-stack">
                  <span className="field-label">Workspace connection</span>
                  <Select
                    label="Mobile workspace connection"
                    value={connection.id}
                    onChange={(value) => {
                      setSelected(value);
                      setMobileNavOpen(false);
                    }}
                    options={connections.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                  />
                </div>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={cycleTheme}
                aria-label={`Window Color: ${currentThemeLabel}. Click to switch theme.`}
              >
                <Icon name="theme" />
                Theme: {currentThemeLabel}
              </Button>
              <a
                className="mako-button mako-button--ghost"
                href={`${API_BASE}/docs`}
                target="_blank"
                rel="noreferrer"
                onClick={() => setMobileNavOpen(false)}
              >
                <Icon name="arrow" />
                API documentation
              </a>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setMobileNavOpen(false);
                  setPanel(true);
                }}
              >
                <Icon name="workspace" />
                Workspace access
              </Button>
              {connection && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    setMobileNavOpen(false);
                    void disconnect();
                  }}
                >
                  <Icon name="disconnect" />
                  Disconnect
                </Button>
              )}
            </div>
          </DrawerContent>
        </MakoDrawer>

        {panel && (
          <Drawer
            title="Workspace access"
            onClose={() => {
              setPanel(false);
              setError("");
            }}
          >
            {connection && (
              <section className="form-stack">
                <h2 className="section-title">{connection.workspace_name}</h2>
                <p className="help mono">{connection.workspace_id}</p>
                <p className="muted">{connection.access}</p>
                <Link
                  className="text-button"
                  href="/keys"
                  onClick={() => setPanel(false)}
                >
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
                    notify("Connection renamed");
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <label className="field">
                  <span>Connection name</span>
                  <Input
                    value={rename}
                    onChange={(event) => setRename(event.target.value)}
                    placeholder={connection.name}
                    required
                    maxLength={80}
                  />
                </label>
                <Button type="submit" disabled={!rename.trim()}>
                  Rename connection
                </Button>
              </form>
            )}
            <Separator className="panel-section" />
            <div className="form-stack">
              <h2 className="section-title">Connect workspace</h2>
              {connectForm}
            </div>
            <details className="panel-section">
              <summary>Create a new workspace API key</summary>
              <div style={{ marginTop: 12 }}>{bootstrapForm}</div>
            </details>
            {createdKey && <div className="panel-section">{keyReveal}</div>}
          </Drawer>
        )}

        <Toaster toaster={toaster} />
      </div>
    </SoundProvider>
  );
}
