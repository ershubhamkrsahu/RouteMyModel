import { notFound } from "next/navigation";
import DashboardPage from "../components/DashboardPage";

// Dashboard content is gated by a client-side workspace session, so it is not
// present in the prerendered static shell.
export const instant = false;

const sections = ["models", "playground", "usage", "keys", "settings"] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const titles: Record<string, string> = {
    models: "Models",
    playground: "Playground",
    usage: "Usage",
    keys: "API keys",
    settings: "Settings",
  };
  return {
    title: `${titles[section] ?? "Workspace"} | RouteMyModel`,
    robots: { index: false, follow: false },
  };
}

export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section: requestedSection } = await params;
  const section = sections.find((item) => item === requestedSection);
  if (!section) notFound();
  return <DashboardPage section={section} />;
}
