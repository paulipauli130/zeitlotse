import type { Metadata, Viewport } from "next";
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
    apple: [{ url: "/icon.svg", sizes: "512x512", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#071a33",
  width: "device-width",
  initialScale: 1,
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
      <body><ThemeProvider>{children}</ThemeProvider><ServiceWorkerRegister /><DiagnosticsCapture /></body>
    </html>
  );
}
