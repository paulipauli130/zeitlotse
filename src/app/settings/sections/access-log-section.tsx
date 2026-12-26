import { useAccount } from "@/components/account";
import { formatCalendarDate } from "@/lib/format";
import { Hint, listClass, Section, useList } from "../ui";

type Access = { action: string; area: string; actor: string; day: string | null; from: string | null; to: string | null; reason: string | null; count: number; at: string };

const areas: Record<string, string> = {
  overview: "Übersicht aller Mitarbeitenden", summary: "Auswertung", year: "Jahresübersicht", pdf: "Arbeitszeitnachweis (PDF)", calendar: "Kalender mit Abwesenheiten",
  vacation: "Urlaubskonto", adjustments: "Anpassungen des Gleitzeitkontos", schedules: "Arbeitszeitmodelle", times: "Zeitbuchungen", profile: "Angaben zur Person",
};
const changes: Record<string, string> = {
  "employer.account_created": "Konto angelegt", "employer.invited_again": "Einladung erneut verschickt", "employer.requested": "Zuordnung angefragt", "employer.request_withdrawn": "Anfrage zurückgezogen",
  "employer.person_changed": "Name oder E-Mail-Adresse geändert", "employer.mode_changed": "Arbeitgebermodus ein- oder ausgeschaltet", "employer.mail_server_changed": "E-Mail-Versand der Installation geändert",
  "employer.admin_added": "Neuer Administrator", "employer.admin_removed": "Administrator entfernt",
  "account.lock": "Konto gesperrt", "account.unlock": "Konto entsperrt", "account.sign_out": "Überall abgemeldet", "account.make_admin": "Zum Administrator gemacht", "account.make_user": "Adminrechte entzogen",
  "calendar.entries_created": "Kalendereintrag angelegt", "calendar.imported": "Kalendereinträge übernommen", "public_holidays.imported": "Feiertage eingetragen", "vacation.entitlement_saved": "Urlaubsanspruch geändert",
  "workday.closed": "Arbeitstag abgeschlossen", "workday.reopened": "Arbeitstag wieder geöffnet", "workday.deleted": "Arbeitstag gelöscht",
  "workday.corrected": "Tagessaldo korrigiert", "account.adjusted": "Gleitzeitkonto angepasst", "time_entry.manual_created": "Zeitbuchung nachgetragen", "profile.updated": "Angaben zur Person geändert",
};
const things: Record<string, string> = { absence: "Abwesenheit", school_day: "Berufsschultag", standby_day: "Bereitschaft", school_template: "Berufsschulvorlage", work_schedule: "Arbeitszeitmodell", time_entry: "Zeitbuchung" };
const verbs: Record<string, string> = { created: "angelegt", updated: "geändert", deleted: "gelöscht", cancelled: "storniert", generated: "erzeugt" };

function title({ action, area }: Access) {
  if (action === "employer.viewed") return "Angesehen: " + (areas[area] ?? area);
  return changes[action] ?? (things[area] ?? area) + " " + (verbs[action.split(".")[1]] ?? "geändert");
}

export function AccessLogSection({ timezone }: { timezone: string }) {
  const { managedBy } = useAccount();
  const { items, error } = useList<Access>("/api/v1/access-log");
  // Stays readable after the mode was switched off, but does not concern everyone.
  if (!managedBy && !items.length) return null;
  const period = ({ day, from, to }: Access) => day ? formatCalendarDate(day) : from ? formatCalendarDate(from) + (to && to !== from ? " – " + formatCalendarDate(to) : "") : "";
  return (
    <Section title="Zugriffe auf meine Daten" id="access-log">
      <Hint>Wer deine Daten in Zeitlotse geöffnet oder geändert hat, die letzten 300 Einträge. Zugriffe direkt auf dem Server, in der Datenbank oder in Backups stehen hier nicht. Der Datenexport enthält alle Einträge mit alten und neuen Werten.</Hint>
      {error}
      <ul className={listClass + " max-h-96 overflow-y-auto"}>
        {items.map((item, index) => (
          <li key={index} className="py-2">
            <strong>{title(item)}</strong>{period(item) && " · " + period(item)}{item.count > 1 && " · " + item.count + "-mal an diesem Tag"}
            <span className="block text-xs text-[var(--muted)]">{item.actor} · {new Date(item.at).toLocaleString("de-DE", { timeZone: timezone, dateStyle: "short", timeStyle: "short" })}{item.reason && " · Grund: " + item.reason}</span>
          </li>
        ))}
        {!items.length && !error && <li className="py-2 text-[var(--muted)]">Bisher keine Zugriffe.</li>}
      </ul>
    </Section>
  );
}
