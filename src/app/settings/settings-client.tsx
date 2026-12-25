"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTimeFormat } from "@/components/time-format";
import { ThemeSettings } from "@/components/theme-settings";
import { apiFetch, errorText } from "@/lib/api-client";
import { InfoSections } from "./sections/info-sections";
import { ProfileSection } from "./sections/profile-section";
import { ReportDetailsSection } from "./sections/report-details-section";
import { ScheduleSection } from "./sections/schedule-section";
import { TimeEntrySection } from "./sections/time-entry-section";
import { TimeFormatSection } from "./sections/time-format-section";
import type { Profile, Run } from "./types";
import { Hint, primaryButton, Section } from "./ui";

export function SettingsClient({ timezone }: { timezone: string }) {
  const timeFormat = useTimeFormat();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { void apiFetch<Profile>("/api/v1/profile").then(setProfile).catch((error: unknown) => setMessage(errorText(error))); }, []);

  const run: Run = async (task) => {
    setBusy(true);
    setMessage("");
    try { setMessage(await task() || "Änderung gespeichert."); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  };
  const props = { timezone, busy, run };

  return (
    <main className="zeit-app zeit-settings-page mx-auto min-h-screen max-w-4xl px-4 py-8 sm:px-8">
      <Link href="/" className="text-sm font-semibold text-[var(--brand)] underline">← Dashboard</Link>
      <p className="mt-8 text-sm font-semibold text-[var(--brand)]">VERWALTUNG</p>
      <h1 className="mt-2 text-3xl font-bold">Einstellungen</h1>
      <p className="mt-2 text-sm"><Link href="/welcome" className="text-[var(--brand)] underline">Einrichtungsassistent öffnen</Link></p>
      <ThemeSettings />
      {/* Sticky, because the forms are far below the top of this long page. */}
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}
      <ProfileSection {...props} profile={profile} />
      {profile && <ReportDetailsSection {...props} profile={profile} />}
      <TimeFormatSection {...props} />
      <Section title="Benachrichtigungen">
        <Hint>Lass dich per E-Mail an fehlende Tage, vergessenes Ausstempeln oder deinen Gleitzeitsaldo erinnern.</Hint>
        <Link href="/settings/notifications" className={"mt-4 inline-flex text-sm " + primaryButton}>Benachrichtigungen einstellen</Link>
      </Section>
      {/* A new form, so its hours follow a changed display. */}
      <ScheduleSection key={timeFormat} {...props} />
      <TimeEntrySection {...props} />
      <Section title="Urlaub, Feiertage, freie Tage und Berufsschule">
        <Hint>Alle freien Tage trägst du direkt im Kalender ein, auch Krankheit, Berufsschule und gesetzliche Feiertage.</Hint>
        <Link href="/calendar" className={"mt-4 inline-flex text-sm " + primaryButton}>Kalender öffnen</Link>
      </Section>
      <InfoSections />
    </main>
  );
}
