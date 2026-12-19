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
    process.env.NEXT_PUBLIC_SITE_URL ??
      "https://routemymodel.137.23.54.37.sslip.io",
  ),
  title: "RouteMyModel | Model catalog and inference routing",
  description:
    "Browse a warm catalog of workspace models, inspect artifacts, and run OpenAI-compatible inference from one control plane.",
  openGraph: {
    title: "RouteMyModel | Model catalog and inference routing",
    description:
      "Browse a warm catalog of workspace models, inspect artifacts, and run OpenAI-compatible inference from one control plane.",
    siteName: "RouteMyModel",
    type: "website",
  },
  robots: { index: false, follow: false },
  twitter: { card: "summary_large_image", images: ["/opengraph-image"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{const t=localStorage.getItem('rmm-theme');document.documentElement.dataset.theme=(t==='dark'||t==='light')?t:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch{document.documentElement.dataset.theme='light'}`,
          }}
        />
        <WorkspaceShell>{children}</WorkspaceShell>
      </body>
    </html>
  );
}
