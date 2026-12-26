export type Profile = { id: string; name: string; email: string; timezone: string; federal_state: string | null; employer: string | null; personnel_number: string | null; time_card_number: string | null; labour_hints: boolean; minor_until: string | null; entry_kinds: string[] | null };
export type Schedule = {
  id: string; name: string; valid_from: string; valid_until: string | null;
  monday_minutes: number; tuesday_minutes: number; wednesday_minutes: number; thursday_minutes: number;
  friday_minutes: number; saturday_minutes: number; sunday_minutes: number;
};
export type Template = { id: string; weekday: number; valid_from: string; valid_until: string | null; credit_minutes: number; active: boolean };
export type TimeEntry = { id: string; entry_type: string; starts_at: string; ends_at: string | null; source: string; updated_at: string; /** Name of the administrator who entered it. */ entered_by: string | null };

/** Runs a change, shows the returned text (or a default) and reports errors in one place. */
export type Run = (task: () => Promise<string | void>) => Promise<void>;
export type SectionProps = { timezone: string; busy: boolean; run: Run };
