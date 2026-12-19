"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useWorkspace } from "../WorkspaceShell";
import { useResource, bytes } from "../data";

export default function Settings() {
  const { connection } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const workspace = useResource<{ max_artifact_bytes: number }>("/workspace", {
    max_artifact_bytes: 0,
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Configuration
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Workspace configuration and appearance.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav
          className="flex flex-wrap gap-1 lg:sticky lg:top-20 lg:flex-col lg:self-start"
          aria-label="Settings sections"
        >
          {[
            ["#workspace", "Workspace"],
            ["#appearance", "Appearance"],
            ["#security", "Security"],
            ["#storage", "Storage"],
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                className: "justify-start",
              })}
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="space-y-6">
          <Card id="workspace" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Workspace</CardTitle>
              <CardDescription>
                Active workspace connection details.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y">
              {[
                ["Name", connection.workspace_name],
                ["Identifier", connection.workspace_id],
                ["Access", connection.access],
                ["Connection", connection.name],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="grid gap-1 py-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4"
                >
                  <div className="text-sm font-medium">{label}</div>
                  <div className="font-mono text-sm text-muted-foreground break-all">
                    {value}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card id="appearance" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>
                Choose between light, dark, or system color theme.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="inline-flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={theme === "light" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme("light")}
                >
                  <Sun className="size-4" />
                  Light
                </Button>
                <Button
                  type="button"
                  variant={theme === "dark" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme("dark")}
                >
                  <Moon className="size-4" />
                  Dark
                </Button>
                <Button
                  type="button"
                  variant={theme === "system" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setTheme("system")}
                >
                  <Monitor className="size-4" />
                  System
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card id="security" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Security and API access</CardTitle>
              <CardDescription>
                Connections use a server-managed session tied to the originating
                key. Revoking or expiring that key also disables the connection.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/keys">
                Manage API keys
              </Link>
            </CardContent>
          </Card>

          <Card id="storage" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Storage</CardTitle>
              <CardDescription>
                Artifact upload limits and verification policy.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="divide-y">
                <div className="grid gap-1 py-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4">
                  <div>
                    <div className="text-sm font-medium">Upload limit</div>
                    <div className="text-xs text-muted-foreground">
                      Maximum size for one artifact
                    </div>
                  </div>
                  <div className="text-sm">
                    {workspace.data.max_artifact_bytes
                      ? bytes(workspace.data.max_artifact_bytes)
                      : "Unavailable"}
                  </div>
                </div>
                <div className="grid gap-1 py-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4">
                  <div className="text-sm font-medium">Validation</div>
                  <div className="text-sm text-muted-foreground">
                    SHA-256 integrity verification before inference
                  </div>
                </div>
                <div className="grid gap-1 py-3 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4">
                  <div className="text-sm font-medium">Model deletion</div>
                  <div className="text-sm text-muted-foreground">
                    Permanent cleanup of owned files, with retries if storage is
                    unavailable
                  </div>
                </div>
              </div>
              <Separator />
              <Link
                className="inline-block text-sm font-medium text-primary hover:underline"
                href="/models"
              >
                Manage model artifacts →
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
