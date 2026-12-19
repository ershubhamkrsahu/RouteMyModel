"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  Box,
  Building2,
  ExternalLink,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sun,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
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

interface WorkspaceContext {
  connection: Connection;
  revision: number;
  refresh: () => void;
  request: (path: string, init?: RequestInit) => Promise<Response>;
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

export default function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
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
    toast(title, description ? { description } : undefined);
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

  useEffect(() => {
    localStorage.removeItem("rmm-accounts");
    localStorage.removeItem("rmm-active-account");
    localStorage.removeItem("rmm-sidebar");
    localStorage.removeItem("rmm-mako-theme");
    localStorage.removeItem("rmm-sound");
    const timer = setTimeout(() => {
      void loadConnections();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConnections]);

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

  function toggleTheme() {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }

  const connectForm = (
    <form onSubmit={connect} className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Connect with a workspace API key. This is a workspace connection, not a
        personal user account.
      </p>
      <div className="space-y-2">
        <Label htmlFor="connect-name">Connection name</Label>
        <Input
          id="connect-name"
          name="name"
          required
          maxLength={80}
          placeholder="Production"
          autoComplete="organization"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="connect-key">Workspace API key</Label>
        <Input
          id="connect-key"
          name="key"
          type="password"
          required
          autoComplete="off"
          placeholder="rmm_…"
          spellCheck={false}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        The key is verified by the server. Your browser receives an HttpOnly
        session cookie; the secret is not saved in browser storage.
      </p>
      {error && !createdKey && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" className="w-full" disabled={connecting}>
        {connecting ? "Connecting…" : "Connect workspace"}
      </Button>
    </form>
  );

  const bootstrapForm = (
    <form onSubmit={bootstrapWorkspace} className="space-y-4 pt-3">
      <p className="text-sm text-muted-foreground">
        No key yet? Create a workspace and generate its first API key. Save the
        key before closing.
      </p>
      <div className="space-y-2">
        <Label htmlFor="bootstrap-workspace">Workspace name</Label>
        <Input
          id="bootstrap-workspace"
          name="workspace_name"
          required
          maxLength={128}
          placeholder="My Workspace"
          autoComplete="organization"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="bootstrap-connection">Connection name</Label>
        <Input
          id="bootstrap-connection"
          name="connection_name"
          required
          maxLength={80}
          placeholder="This browser"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Format: workspace name (1–128 chars), connection name (1–80 chars). The
        generated key starts with <code className="font-mono">rmm_</code> and is
        shown once.
      </p>
      {bootstrapError && (
        <Alert variant="destructive">
          <AlertDescription>{bootstrapError}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" className="w-full" disabled={bootstrapping}>
        {bootstrapping ? "Creating key…" : "Create workspace and API key"}
      </Button>
    </form>
  );

  const keyReveal = (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          Workspace created. Save this API key now — it is shown only once.
        </AlertDescription>
      </Alert>
      <div className="space-y-2">
        <Label htmlFor="created-api-key">New API key</Label>
        <Input
          id="created-api-key"
          readOnly
          value={createdKey}
          className="font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
      </div>
      <div className="flex flex-wrap gap-2">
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
          variant="outline"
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
      <p className="text-xs text-muted-foreground">
        Use this key to connect from another browser or service. You can create
        more keys from the API keys page.
      </p>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/60">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold tracking-tight"
            aria-label="RouteMyModel home"
          >
            <Box className="size-5 text-primary" />
            <span>RouteMyModel</span>
          </Link>

          {initialized && connection && (
            <nav
              className="hidden lg:flex items-center gap-1 mx-auto"
              aria-label="Main navigation"
            >
              {navigation.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={buttonVariants({
                      variant: active ? "secondary" : "ghost",
                      size: "sm",
                    })}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-2">
            {initialized && connection && (
              <Badge
                variant={
                  health === "Cluster ready"
                    ? "secondary"
                    : health === "Degraded"
                      ? "outline"
                      : "destructive"
                }
                className="hidden md:inline-flex gap-1.5 font-normal"
              >
                <span
                  className={`size-1.5 rounded-full ${
                    health === "Cluster ready"
                      ? "bg-emerald-500"
                      : health === "Degraded"
                        ? "bg-amber-500"
                        : "bg-destructive"
                  }`}
                />
                {health}
              </Badge>
            )}

            {initialized && connection && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={refresh}
                aria-label="Refresh workspace"
                title="Refresh workspace"
              >
                <RefreshCw className="size-4" />
              </Button>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title="Toggle color theme"
            >
              <Sun className="size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            </Button>

            {initialized && connection && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Account menu"
                  className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <WorkspaceAvatar
                    workspaceId={connection.workspace_id}
                    workspaceName={connection.workspace_name}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>
                      <div className="font-medium truncate">
                        {connection.workspace_name}
                      </div>
                      <div className="text-xs font-mono text-muted-foreground truncate">
                        {connection.workspace_id}
                      </div>
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    render={<Link href="/keys" className="w-full" />}
                  >
                    <KeyRound className="size-4" />
                    Manage API keys
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    render={
                      <a
                        href={`${API_BASE}/docs`}
                        target="_blank"
                        rel="noreferrer"
                        className="w-full"
                      />
                    }
                  >
                    <ExternalLink className="size-4" />
                    API documentation
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setPanel(true)}>
                    <Building2 className="size-4" />
                    Workspace access
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => void disconnect()}
                  >
                    <LogOut className="size-4" />
                    Disconnect
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="size-5" />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {!initialized ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : !connection ? (
          <Card className="mx-auto my-8 max-w-lg">
            <CardHeader>
              <CardDescription className="uppercase tracking-wider text-xs font-medium">
                Workspace Access
              </CardDescription>
              <CardTitle className="text-2xl">Connect your workspace</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {createdKey ? (
                keyReveal
              ) : (
                <>
                  {connectForm}
                  <Separator />
                  <details className="group">
                    <summary className="cursor-pointer text-sm font-medium hover:underline">
                      Create a new workspace API key
                    </summary>
                    {bootstrapForm}
                  </details>
                </>
              )}
            </CardContent>
          </Card>
        ) : (
          <Context.Provider
            value={{
              connection,
              revision,
              refresh,
              request,
              notify,
            }}
          >
            <div key={connection.id} className="space-y-6">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Workspace
                </span>
                <div className="w-64">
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
              </div>
              <div>{children}</div>
            </div>
          </Context.Provider>
        )}
      </main>

      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="right" className="w-72 p-6">
          <SheetHeader className="p-0 pb-4 border-b">
            <SheetTitle>RouteMyModel</SheetTitle>
          </SheetHeader>
          {connection && (
            <nav className="mt-4 flex flex-col gap-1" aria-label="Mobile navigation">
              {navigation.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={buttonVariants({
                      variant: active ? "secondary" : "ghost",
                      className: "justify-start gap-2.5",
                    })}
                  >
                    <Icon name={item.icon} size={16} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}
          <Separator className="my-4" />
          <div className="flex flex-col gap-3">
            {connection && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Workspace connection
                </Label>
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
              className="justify-start gap-2.5"
              onClick={toggleTheme}
            >
              <Sun className="size-4 dark:hidden" />
              <Moon className="hidden size-4 dark:block" />
              <span>Toggle theme</span>
            </Button>
            <a
              className={buttonVariants({
                variant: "ghost",
                className: "justify-start gap-2.5",
              })}
              href={`${API_BASE}/docs`}
              target="_blank"
              rel="noreferrer"
              onClick={() => setMobileNavOpen(false)}
            >
              <ExternalLink className="size-4" />
              <span>API documentation</span>
            </a>
            <Button
              type="button"
              variant="ghost"
              className="justify-start gap-2.5"
              onClick={() => {
                setMobileNavOpen(false);
                setPanel(true);
              }}
            >
              <Building2 className="size-4" />
              <span>Workspace access</span>
            </Button>
            {connection && (
              <Button
                type="button"
                variant="destructive"
                className="justify-start gap-2.5"
                onClick={() => {
                  setMobileNavOpen(false);
                  void disconnect();
                }}
              >
                <LogOut className="size-4" />
                <span>Disconnect</span>
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {panel && (
        <Drawer
          title="Workspace access"
          onClose={() => {
            setPanel(false);
            setError("");
          }}
        >
          <div className="space-y-6">
            {connection && (
              <div className="space-y-1">
                <h3 className="font-semibold">{connection.workspace_name}</h3>
                <p className="text-xs font-mono text-muted-foreground">
                  {connection.workspace_id}
                </p>
                <p className="text-sm text-muted-foreground">
                  {connection.access}
                </p>
                <Link
                  className="inline-block text-sm font-medium text-primary hover:underline pt-1"
                  href="/keys"
                  onClick={() => setPanel(false)}
                >
                  Manage API keys →
                </Link>
              </div>
            )}
            {connection && (
              <>
                <Separator />
                <form
                  className="space-y-3"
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
                  <div className="space-y-2">
                    <Label htmlFor="rename-connection">Connection name</Label>
                    <Input
                      id="rename-connection"
                      value={rename}
                      onChange={(event) => setRename(event.target.value)}
                      placeholder={connection.name}
                      required
                      maxLength={80}
                    />
                  </div>
                  <Button type="submit" variant="secondary" disabled={!rename.trim()}>
                    Rename connection
                  </Button>
                </form>
              </>
            )}
            <Separator />
            <div className="space-y-3">
              <h3 className="font-semibold">Connect workspace</h3>
              {connectForm}
            </div>
            <Separator />
            <details>
              <summary className="cursor-pointer text-sm font-medium hover:underline">
                Create a new workspace API key
              </summary>
              {bootstrapForm}
            </details>
            {createdKey && (
              <>
                <Separator />
                {keyReveal}
              </>
            )}
          </div>
        </Drawer>
      )}

      <Toaster />
    </div>
  );
}
