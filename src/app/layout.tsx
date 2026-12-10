import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "./service-worker-register";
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

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body>{children}<ServiceWorkerRegister /></body></html>;
}
