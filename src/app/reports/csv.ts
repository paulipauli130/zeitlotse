import { formatMinutes } from "@/lib/format";
import type { Day, Summary } from "./types";

export const statusLabels: Record<Day["status"], string> = { closed: "Abgeschlossen", open: "Offen", missing: "Ohne Buchung" };

/** Spreadsheets run cells starting with these characters as formulas; the sign of numbers is safe. */
function cell(value: string | number) {
  const text = String(value);
  const safe = /^[=+@\t\r-]/.test(text) && !/^-?\d+$/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

/** The balance column holds the booked journal balance, so it adds up to the total below. */
export function buildCsv(data: Summary): string {
  const rows: Array<Array<string | number>> = [
    ["Datum", "Ist (hh:mm)", "Soll (hh:mm)", "Tagessaldo (hh:mm)", "Tagessaldo (Minuten)", "Status"],
    ...data.days.map((day) => [
      day.local_date, formatMinutes(day.actualMinutes), day.targetMinutes === null ? "" : formatMinutes(day.targetMinutes),
      formatMinutes(day.ledgerMinutes), day.ledgerMinutes, statusLabels[day.status],
    ]),
    [],
    ["Summe", formatMinutes(data.totals.actualMinutes), formatMinutes(data.totals.targetMinutes), formatMinutes(data.totals.balanceMinutes), data.totals.balanceMinutes, ""],
    ["Gleitzeitkonto gesamt", "", "", formatMinutes(data.lifetimeBalanceMinutes), data.lifetimeBalanceMinutes, ""],
  ];
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
