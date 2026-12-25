import { formatHours, type TimeFormat } from "@/lib/format";
import type { Day, Summary } from "./types";

export const statusLabels: Record<Day["status"], string> = { closed: "Abgeschlossen", open: "Offen", missing: "Ohne Buchung", note: "Nur Notiz" };

/** Spreadsheets run cells starting with these characters as formulas; the sign of numbers is safe. */
function cell(value: string | number) {
  const text = String(value);
  const safe = /^[=+@\t\r-]/.test(text) && !/^-?\d+(,\d+)?$/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

/** The balance column holds the booked journal balance, so it adds up to the total below. */
export function buildCsv(data: Summary, format: TimeFormat = "clock"): string {
  // Spreadsheets read a decimal number only with a plain hyphen as its sign.
  const hours = (minutes: number) => format === "decimal" ? formatHours(minutes, format).replace("−", "-") : formatHours(minutes, format);
  const unit = format === "decimal" ? "Dezimalstunden" : "hh:mm";
  const rows: Array<Array<string | number>> = [
    ["Datum", "Ist (" + unit + ")", "Soll (" + unit + ")", "Tagessaldo (" + unit + ")", "Tagessaldo (Minuten)", "Status", "Notiz"],
    ...data.days.map((day) => [
      day.local_date, hours(day.actualMinutes), day.targetMinutes === null ? "" : hours(day.targetMinutes),
      hours(day.ledgerMinutes), day.ledgerMinutes, statusLabels[day.status], day.note ?? "",
    ]),
    [],
    ["Summe", hours(data.totals.actualMinutes), hours(data.totals.targetMinutes), hours(data.totals.balanceMinutes), data.totals.balanceMinutes, "", ""],
    ["Gleitzeitkonto gesamt", "", "", hours(data.lifetimeBalanceMinutes), data.lifetimeBalanceMinutes, "", ""],
  ];
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
