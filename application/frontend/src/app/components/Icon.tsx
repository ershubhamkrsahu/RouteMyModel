export type IconName = "overview" | "models" | "playground" | "usage" | "keys" | "workspace" | "theme" | "plus" | "search" | "upload" | "refresh" | "trash" | "lock" | "globe" | "arrow";

export default function Icon({ name, size = 16, className }: { name: IconName; size?: number; className?: string }) {
  const paths: Record<IconName, string> = {
    overview: "M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z",
    models: "m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
    playground: "m8 6-5 6 5 6M16 6l5 6-5 6M14 4l-4 16",
    usage: "M4 19V5m0 14h16M8 15v-4m4 4V7m4 8V9m4 6V4",
    keys: "M7 14a5 5 0 1 1 4.9-6H21v4h-3v3h-4v-3h-2.1A5 5 0 0 1 7 14Zm0-5h.01",
    workspace: "M3 21h18M5 21V5l7-3 7 3v16M9 9h.01M15 9h.01M9 13h.01M15 13h.01M10 21v-4h4v4",
    theme: "M12 3a9 9 0 1 0 9 9c0-.5-.4-1-1-1h-3a2 2 0 0 1-2-2 2 2 0 0 1 1-1.7c.6-.3 1-.9 1-1.5 0-1.5-2.2-2.8-5-2.8ZM7.5 12h.01M10 7h.01M15 15h.01",
    plus: "M12 5v14m-7-7h14",
    search: "m20 20-4.5-4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z",
    upload: "M12 16V4m0 0L7 9m5-5 5 5M4 16v4h16v-4",
    refresh: "M20 7v5h-5M4 17v-5h5m9-3a7 7 0 0 0-12-2L4 9m16 6-2 2a7 7 0 0 1-12-2",
    trash: "M4 7h16m-10 4v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3",
    lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4",
    globe: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM2 12h20M12 2a15 15 0 0 1 0 20m0-20a15 15 0 0 0 0 20",
    arrow: "M7 17 17 7M7 7h10v10",
  };

  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
