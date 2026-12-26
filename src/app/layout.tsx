import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { ServiceWorkerRegister } from "./service-worker-register";
import { DiagnosticsCapture } from "@/components/diagnostics-capture";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zeitlotse – Deine Zeit. Dein Überblick.",
  description: "Persönliche Arbeitszeitverwaltung mit Gleitzeitkonto.",
  applicationName: "Zeitlotse",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Zeitlotse", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    // iPhones ignore SVG here and round the corners themselves.
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#071a33",
  width: "device-width",
  initialScale: 1,
  // The installed app draws below the status bar; globals.css keeps the content clear of it.
  viewportFit: "cover",
};

const themeInitScript = `try {
  var saved = localStorage.getItem("zeitlotse-theme");
  var mode = saved === "light" || saved === "system" || saved === "dark" ? saved : "dark";
  var resolved = mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
} catch {
  document.documentElement.dataset.theme = "dark";
  document.documentElement.style.colorScheme = "dark";
}`;

// The browser may send this before React runs. The settings use it for their install button.
const installScript = `addEventListener("beforeinstallprompt", function (event) { event.preventDefault(); window.zeitlotseInstall = event; });`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Reading the nonce renders pages per request, so that no cached HTML carries an old nonce.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="de" data-theme="dark" suppressHydrationWarning>
      <head><script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeInitScript + "\n" + installScript }} /></head>
      <body><ThemeProvider>{children}</ThemeProvider><ServiceWorkerRegister /><DiagnosticsCapture /></body>
    </html>
  );
}
