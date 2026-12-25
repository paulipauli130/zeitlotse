import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Day } from "@/app/reports/types";
import { formatMinutes, type TimeFormat } from "@/lib/format";
import { eachDay, isoWeekday } from "@/domain/calendar/entries";
import type { DayDetail } from "./report-details";
import { remark, renderReport, reportFileName } from "./report-pdf";

const none: DayDetail = { intervals: [], breakMinutes: 0, kind: null, description: null, halfDay: false, note: null, standbyMinutes: 0 };
const closed = (date: string, actual = 495): Day => ({ local_date: date, status: "closed", targetMinutes: 480, scheduledMinutes: 480, actualMinutes: actual, balanceMinutes: actual - 480, ledgerMinutes: actual - 480, note: null });

function sample(from: string, to: string) {
  const details = new Map<string, DayDetail>();
  const days: Day[] = [];
  for (const date of eachDay(from, to)) {
    if (isoWeekday(date) > 5) continue;
    if (date.endsWith("-25")) { days.push(closed(date, 480)); details.set(date, { ...none, kind: "public_holiday", description: "Erster Weihnachtstag" }); continue; }
    if (isoWeekday(date) === 2) { days.push(closed(date, 480)); details.set(date, { ...none, kind: "school" }); continue; }
    if (date.endsWith("-30")) { days.push({ ...closed(date), status: "missing", ledgerMinutes: 0, actualMinutes: 0 }); continue; }
    days.push(closed(date));
    details.set(date, { ...none, intervals: isoWeekday(date) === 3 ? [["06:58", "12:00"], ["12:45", "15:58"]] : [["07:00", "15:45"]], breakMinutes: 30, standbyMinutes: isoWeekday(date) === 5 ? 900 : 0 });
  }
  const sum = (pick: (day: Day) => number) => days.reduce((total, day) => total + pick(day), 0);
  return {
    summary: { from, to, today: to, days, totals: { actualMinutes: sum((day) => day.actualMinutes), targetMinutes: sum((day) => day.targetMinutes ?? 0), balanceMinutes: sum((day) => day.ledgerMinutes) }, lifetimeBalanceMinutes: 754, hints: [] },
    details,
    person: { name: "Łucja Müller-Yılmaz", employer: "Beispielwerke GmbH & Co. KG", personnelNumber: "0012345", timeCardNumber: "Z-998877", timezone: "Europe/Berlin", timeFormat: "clock" as TimeFormat },
  };
}

const pageCount = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length;

describe("PDF time sheet", () => {
  it("fits a full month on one page", async () => {
    const pdf = await renderReport(sample("2026-12-01", "2026-12-31"));
    if (process.env.PDF_SAMPLE_DIR) writeFileSync(process.env.PDF_SAMPLE_DIR + "/monat.pdf", pdf);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pageCount(pdf)).toBe(1);
  });

  it("starts every month of a longer period on a new page", async () => {
    const pdf = await renderReport(sample("2026-11-10", "2027-01-20"));
    if (process.env.PDF_SAMPLE_DIR) writeFileSync(process.env.PDF_SAMPLE_DIR + "/quartal.pdf", pdf);
    expect(pageCount(pdf)).toBe(3);
  });

  it("also fits with decimal hours", async () => {
    const data = sample("2026-12-01", "2026-12-31");
    const pdf = await renderReport({ ...data, person: { ...data.person, timeFormat: "decimal" } });
    if (process.env.PDF_SAMPLE_DIR) writeFileSync(process.env.PDF_SAMPLE_DIR + "/dezimal.pdf", pdf);
    expect(pageCount(pdf)).toBe(1);
  });

  it("shortens a day with absurdly many bookings and says so", async () => {
    const intervals = Array.from({ length: 140 }, (_, index): [string, string] => ["08:" + String(index % 60).padStart(2, "0"), "09:00"]);
    expect(remark(closed("2026-12-01"), { ...none, intervals }, formatMinutes)).toBe("140 Buchungen, gezeigt sind die erste und die letzte Zeit");
    const data = sample("2026-12-01", "2026-12-31");
    for (const date of data.details.keys()) data.details.set(date, { ...none, intervals });
    expect(pageCount(await renderReport(data))).toBeLessThanOrEqual(2);
  });

  it("names the file after the month or the period", () => {
    expect(reportFileName({ from: "2027-02-01", to: "2027-02-28" })).toBe("arbeitszeitnachweis-2027-02.pdf");
    expect(reportFileName({ from: "2027-02-01", to: "2027-02-27" })).toBe("arbeitszeitnachweis-2027-02-01-bis-2027-02-27.pdf");
  });

  it("explains absences, corrections and days that are not final", () => {
    expect(remark(closed("2026-12-25"), { ...none, kind: "public_holiday", description: "Erster Weihnachtstag" }, formatMinutes)).toBe("Erster Weihnachtstag");
    expect(remark({ ...closed("2026-12-01"), ledgerMinutes: 0 }, none, formatMinutes)).toBe("Saldo korrigiert");
    expect(remark({ ...closed("2026-12-01"), status: "open" }, { ...none, kind: "vacation" }, formatMinutes)).toBe("Urlaub, noch offen");
    expect(remark(closed("2026-12-01"), { ...none, standbyMinutes: 900 }, formatMinutes)).toBe("Bereitschaft 15:00 h");
    expect(remark(closed("2026-12-01"), { ...none, kind: "vacation", halfDay: true, note: "Homeoffice" }, formatMinutes)).toBe("Urlaub halbtags, Homeoffice");
    expect(remark(undefined, undefined, formatMinutes)).toBe("");
  });
});
