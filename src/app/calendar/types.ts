import type { EntryKind } from "@/domain/calendar/entries";

export type CalendarEntry = { id: string; kind: EntryKind; startsOn: string; endsOn: string; description: string | null; creditMinutes: number | null; durationMinutes: number | null; status: string; halfDay: boolean };
export type CalendarDay = { date: string; targetMinutes: number | null; closed: boolean };
export type CalendarData = { entries: CalendarEntry[]; days: CalendarDay[] };
export type Period = { startsOn: string; endsOn: string };
