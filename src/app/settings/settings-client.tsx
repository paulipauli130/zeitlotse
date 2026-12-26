"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTimeFormat } from "@/components/time-format";
import { ThemeSettings } from "@/components/theme-settings";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatCalendarDate } from "@/lib/format";
import { useAccount } from "@/components/account";
import { AccessLogSection } from "./sections/access-log-section";
import { DeleteAccountSection } from "./sections/delete-account-section";
import { EntryKindsSection } from "./sections/entry-kinds-section";
import { InfoSections } from "./sections/info-sections";
import { InstallSection } from "./sections/install-section";
import { LabourHintsSection } from "./sections/labour-hints-section";
import { ProfileSection } from "./sections/profile-section";
import { QuickStampSection } from "./sections/quick-stamp-section";
import { ReportDetailsSection } from "./sections/report-details-section";
import { ScheduleSection } from "./sections/schedule-section";
import { TimeEntrySection } from "./sections/time-entry-section";
import { TimeFormatSection } from "./sections/time-format-section";
import type { Profile, Run } from "./types";
import { Hint, primaryButton, Section } from "./ui";

export function SettingsClient({ timezone }: { timezone: string }) {
  const timeFormat = useTimeFormat();
  const { managedBy } = useAccount();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { void apiFetch<Profile>("/api/v1/profile").then(setProfile).catch((error: unknown) => setMessage(errorText(error))); }, []);

  // Sections that wait for the profile do not exist yet when a link to them is opened.
  useEffect(() => { if (profile && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView(); }, [profile]);

  const run: Run = async (task) => {
    setBusy(true);
    setMessage("");
    try { setMessage(await task() || "Änderung gespeichert."); }
    catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  };
  const props = { timezone, busy, run };

  return (
    <main className="zeit-settings-page mx-auto max-w-4xl">
      <h1 className="mt-2 text-3xl font-bold">Einstellungen</h1>
      {managedBy
        ? <p className="mt-2 text-sm">{managedBy.name} verwaltet dieses Konto seit dem {formatCalendarDate(managedBy.since)}. Änderungen an Zeiten, Urlaub und Arbeitszeitmodell nimmt dein Arbeitgeber vor: <a href={"mailto:" + managedBy.contact} className="text-[var(--brand)] underline">{managedBy.contact}</a></p>
        : <p className="mt-2 text-sm"><Link href="/welcome" className="text-[var(--brand)] underline">Einrichtungsassistent öffnen</Link></p>}
      <ThemeSettings />
      {/* Sticky, because the forms are far below the top of this long page. */}
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] bg-slate-50 p-3 text-sm shadow-sm">{message}</p>}
      <AccessLogSection timezone={timezone} />
      <InstallSection {...props} />
      <TimeFormatSection {...props} />
      <ProfileSection {...props} profile={profile} />
      {profile && <ReportDetailsSection {...props} profile={profile} />}
      <Section title="Benachrichtigungen">
        <Hint>Lass dich per Push-Nachricht oder E-Mail an fehlende Tage, vergessenes Ausstempeln oder deinen Gleitzeitsaldo erinnern.</Hint>
        <Link href="/settings/notifications" className={"mt-4 inline-flex text-sm " + primaryButton}>Benachrichtigungen einstellen</Link>
      </Section>
      {/* A new form, so its hours follow a changed display. */}
      <ScheduleSection key={timeFormat} {...props} />
      {profile && <LabourHintsSection {...props} profile={profile} />}
      <TimeEntrySection {...props} />
      <QuickStampSection {...props} />
      {profile && !managedBy && <EntryKindsSection {...props} profile={profile} />}
      <Section title="Urlaub, Feiertage, freie Tage und Berufsschule">
        <Hint>{managedBy ? "Deine freien Tage stehen im Kalender. Eintragen kann sie nur dein Arbeitgeber." : "Alle freien Tage trägst du direkt im Kalender ein, auch Krankheit, Berufsschule und gesetzliche Feiertage."}</Hint>
        <Link href="/calendar" className={"mt-4 inline-flex text-sm " + primaryButton}>Kalender öffnen</Link>
      </Section>
      <InfoSections />
      {!managedBy && <DeleteAccountSection {...props} />}
    </main>
  );
}
