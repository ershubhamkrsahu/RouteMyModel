"use client";
import dynamic from "next/dynamic";
const Overview = dynamic(() => import("./pages/Overview"));
const Models = dynamic(() => import("./pages/Models"));
const Playground = dynamic(() => import("./pages/Playground"));
const Usage = dynamic(() => import("./pages/Usage"));
const Keys = dynamic(() => import("./pages/Keys"));
const Settings = dynamic(() => import("./pages/Settings"));
export type DashboardSection =
  "overview" | "models" | "playground" | "usage" | "keys" | "settings";
export default function DashboardPage({
  section,
}: {
  section: DashboardSection;
}) {
  const Page = {
    overview: Overview,
    models: Models,
    playground: Playground,
    usage: Usage,
    keys: Keys,
    settings: Settings,
  }[section];
  return <Page />;
}
