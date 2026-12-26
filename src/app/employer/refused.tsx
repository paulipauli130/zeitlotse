import Link from "next/link";
import { ErrorBox } from "@/components/assistant";

export const Refused = ({ text }: { text: string }) => (
  <main className="zeit-settings-page mx-auto max-w-4xl">
    <h1 className="mt-2 text-3xl font-bold">Mitarbeitende</h1>
    <ErrorBox>{text}</ErrorBox>
    <p className="mt-4 text-sm"><Link href="/security" className="text-[var(--brand)] underline">Sicherheit öffnen</Link></p>
  </main>
);
