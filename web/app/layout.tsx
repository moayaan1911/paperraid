import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const body = Inter({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-code",
  display: "swap",
});

const SITE = "https://paperraid.vercel.app";
const TITLE = "PaperRaid - Copilot for Research Publications";
const DESCRIPTION =
  "An MCP server that takes a paper from idea to submission: prior work, outline, drafts, verified citations, revision, venue. Zero API keys, zero cost.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "PaperRaid",
  authors: [{ name: "MD Ayaan Siddiqui", url: "https://moayaan.com" }],
  creator: "MD Ayaan Siddiqui",
  keywords: [
    "PaperRaid",
    "MCP server",
    "research paper",
    "citations",
    "literature review",
    "evidence ledger",
    "academic writing",
    "peer review",
  ],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE,
    siteName: "PaperRaid",
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "PaperRaid - Copilot for Research Publications",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og.png"],
    creator: "@moayaan1911",
    site: "@moayaan1911",
  },
};

export const viewport: Viewport = {
  themeColor: "#f7f4ee",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
