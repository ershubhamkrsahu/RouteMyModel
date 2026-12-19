import DashboardPage from "./components/DashboardPage";

// Dashboard content is gated by a client-side workspace session, so it is not
// present in the prerendered static shell.
export const instant = false;

export const metadata = { title: "Overview | RouteMyModel" };

export default function HomePage() {
  return <DashboardPage section="overview" />;
}
