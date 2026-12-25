"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ThemeSettings } from "@/components/theme-settings";
import { apiFetch, errorText } from "@/lib/api-client";
import { AbsenceSection } from "./sections/absence-section";
import { HolidaySection } from "./sections/holiday-section";
import { InfoSections } from "./sections/info-sections";
import { ProfileSection } from "./sections/profile-section";
import { ScheduleSection } from "./sections/schedule-section";
import { SchoolSection } from "./sections/school-section";
import { TimeEntrySection } from "./sections/time-entry-section";
import type { Profile, Run } from "./types";

export function SettingsClient({ timezone }: { timezone: string }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [importCount, setImportCount] = useState(0);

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
      <ThemeSettings />
      {/* Sticky, because the forms are far below the top of this long page. */}
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}
      <ProfileSection {...props} profile={profile} />
      <ScheduleSection {...props} />
      <TimeEntrySection {...props} />
      <AbsenceSection {...props} refreshKey={importCount} />
      <SchoolSection {...props} />
      <HolidaySection {...props} federalState={profile?.federal_state ?? null} onImported={() => setImportCount((count) => count + 1)} />
      <InfoSections />
    </main>
  );
}
