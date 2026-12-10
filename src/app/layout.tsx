import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zeitlotse – Deine Zeit. Dein Überblick.",
  description: "Persönliche Arbeitszeitverwaltung mit Gleitzeitkonto.",
  applicationName: "Zeitlotse",
};

export const viewport: Viewport = {
  themeColor: "#087e78",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body>{children}</body></html>;
}
