export type Profile = { name: string; email: string; timezone: string; federal_state: string | null };
export type Schedule = {
  id: string; name: string; valid_from: string; valid_until: string | null;
  monday_minutes: number; tuesday_minutes: number; wednesday_minutes: number; thursday_minutes: number;
  friday_minutes: number; saturday_minutes: number; sunday_minutes: number;
};
export type Absence = { id: string; absence_type: string; starts_on: string; ends_on: string; partial_credit_minutes: number | null; description: string | null; status: string };
export type SchoolDay = { id: string; local_date: string; status: string; credit_minutes: number };
export type Template = { id: string; weekday: number; valid_from: string; valid_until: string | null; credit_minutes: number; active: boolean };
export type TimeEntry = { id: string; entry_type: string; starts_at: string; ends_at: string | null; note: string | null };

/** Runs a change, shows the returned text (or a default) and reports errors in one place. */
export type Run = (task: () => Promise<string | void>) => Promise<void>;
export type SectionProps = { timezone: string; busy: boolean; run: Run };
