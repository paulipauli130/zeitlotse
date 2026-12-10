import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "./service-worker-register";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zeitlotse – Deine Zeit. Dein Überblick.",
  description: "Persönliche Arbeitszeitverwaltung mit Gleitzeitkonto.",
  applicationName: "Zeitlotse",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Zeitlotse", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#087e78",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body>{children}<ServiceWorkerRegister /></body></html>;
}
