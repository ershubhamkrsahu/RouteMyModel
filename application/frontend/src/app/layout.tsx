import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import WorkspaceShell from "./components/WorkspaceShell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://routemymodel.137.23.54.37.sslip.io",
  ),
  title: "RouteMyModel | Model Inference Control Plane",
  description:
    "Route models across isolated workspaces, validate model artifacts, and run OpenAI-compatible inference from one control plane.",
  openGraph: {
    title: "RouteMyModel | Model Inference Control Plane",
    description:
      "Route models across isolated workspaces, validate model artifacts, and run OpenAI-compatible inference from one control plane.",
    siteName: "RouteMyModel",
    type: "website",
  },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#07090d] text-zinc-100">
        <WorkspaceShell>{children}</WorkspaceShell>
      </body>
    </html>
  );
}
