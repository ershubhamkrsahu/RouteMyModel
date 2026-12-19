import { notFound } from "next/navigation";
import DashboardPage from "../components/DashboardPage";

const sections = ["models", "playground", "usage", "keys"] as const;

export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section: requestedSection } = await params;
  const section = sections.find((item) => item === requestedSection);
  if (!section) notFound();
  return <DashboardPage section={section} />;
}
