import { join } from "node:path";
import pdfmake from "pdfmake";
import type { Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import type { Day, Summary } from "@/app/reports/types";
import { countsAsWorkday } from "@/domain/calendar/count";
import { eachDay, entryKinds, isoWeekday, kindLabels } from "@/domain/calendar/entries";
import { formatCalendarDate, formatDays, formatHours, todayIn } from "@/lib/format";
import type { DayDetail, Person } from "@/server/report-details";

const fontFile = (name: string) => join(process.cwd(), "node_modules", "pdfmake", "fonts", "Roboto", name);
pdfmake.setFonts({ Roboto: { normal: fontFile("Roboto-Regular.ttf"), bold: fontFile("Roboto-Medium.ttf"), italics: fontFile("Roboto-Italic.ttf"), bolditalics: fontFile("Roboto-MediumItalic.ttf") } });
// The document contains text only: nothing may be fetched, and no file but the fonts may be read.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path: string) => path.startsWith(join(process.cwd(), "node_modules", "pdfmake", "fonts")));

const NAVY = "#102b4b";
const MUTED = "#5b6b7d";
const LINE = "#c9d2dc";
const SHADE = "#f1f4f7";
// Millimetres to points. The wide left margin leaves room for the punch holes of a binder.
const mm = (value: number) => value * 2.8346;
const MARGINS: [number, number, number, number] = [mm(25), mm(17), mm(12), mm(15)];
const CONTENT_WIDTH = mm(210) - MARGINS[0] - MARGINS[2];

export type ReportData = { summary: Summary; details: Map<string, DayDetail>; person: Person };

type Hours = (minutes: number) => string;

const longDate = (date: string) => new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
const monthName = (date: string) => new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
const isFullMonth = (from: string, to: string) => from.endsWith("-01") && from.slice(0, 7) === to.slice(0, 7) && Number(to.slice(8)) === new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)), 0)).getUTCDate();

export const reportFileName = ({ from, to }: { from: string; to: string }) =>
  "arbeitszeitnachweis-" + (isFullMonth(from, to) ? from.slice(0, 7) : from + "-bis-" + to) + ".pdf";

/** The remark explains a day at a glance: reason for absence, correction, or a value that is not final. */
export function remark(day: Day | undefined, detail: DayDetail | undefined, hours: Hours): string {
  const parts: string[] = [];
  if (detail?.kind) {
    const label = kindLabels[detail.kind] + (detail.halfDay ? " halbtags" : "");
    parts.push(!detail.description ? label : detail.kind === "public_holiday" ? detail.description : label + " (" + detail.description + ")");
  }
  if (detail?.standbyMinutes) parts.push("Bereitschaft " + hours(detail.standbyMinutes) + " h");
  if (day?.status === "closed" && day.balanceMinutes !== day.ledgerMinutes) parts.push("Saldo korrigiert");
  if (day?.status === "open") parts.push("noch offen");
  if (day?.status === "missing") parts.push("ohne Buchung");
  if (detail && detail.intervals.length > MAX_INTERVALS) parts.push(detail.intervals.length + " Buchungen, gezeigt sind die erste und die letzte Zeit");
  if (detail?.note) parts.push(detail.note);
  return parts.join(", ");
}

const signed = (minutes: number, hours: Hours) => (minutes > 0 ? "+" : "") + hours(minutes);

/** More lines than this on one day are nobody's working day, but would keep the server busy for seconds. */
const MAX_INTERVALS = 12;

function dayRow(date: string, day: Day | undefined, detail: DayDetail | undefined, hours: Hours): TableCell[] {
  const all = detail?.intervals ?? [];
  const shown = all.length > MAX_INTERVALS ? [[all[0][0], all[all.length - 1][1]] as const] : all;
  const cells: TableCell[] = [
    { text: formatCalendarDate(date) },
    { text: shown.map(([start]) => start).join("\n"), alignment: "center" },
    { text: shown.map(([, end]) => end ?? "läuft").join("\n"), alignment: "center" },
    { text: detail?.breakMinutes ? hours(detail.breakMinutes) : "", alignment: "right" },
    { text: day ? hours(day.actualMinutes) : "", alignment: "right" },
    { text: day && day.targetMinutes !== null ? hours(day.targetMinutes) : "", alignment: "right" },
    { text: day?.status === "closed" ? signed(day.ledgerMinutes, hours) : "", alignment: "right" },
    { text: remark(day, detail, hours), color: MUTED },
  ];
  const free = isoWeekday(date) > 5 || detail?.kind === "public_holiday";
  return free ? cells.map((cell) => ({ ...(cell as object), fillColor: SHADE }) as TableCell) : cells;
}

function monthTable(dates: string[], byDate: Map<string, Day>, details: Map<string, DayDetail>, hours: Hours): Content {
  const days = dates.flatMap((date) => byDate.get(date) ?? []);
  const sum = (pick: (day: Day) => number) => days.reduce((total, day) => total + pick(day), 0);
  const head = (text: string, alignment: "left" | "center" | "right" = "right"): TableCell => ({ text, alignment, bold: true, color: "#ffffff", fillColor: NAVY });
  const total = (text: string): TableCell => ({ text, alignment: "right", bold: true });
  return {
    fontSize: 8,
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths: [66, 38, 38, 32, 36, 36, 40, "*"],
      body: [
        [head("Datum", "left"), head("Kommen", "center"), head("Gehen", "center"), head("Pause"), head("Ist"), head("Soll"), head("Saldo"), head("Bemerkung", "left")],
        ...dates.map((date) => dayRow(date, byDate.get(date), details.get(date), hours)),
        [
          { text: "Summe " + monthName(dates[0]), bold: true, colSpan: 3 }, {}, {},
          total(hours(dates.reduce((minutes, date) => minutes + (details.get(date)?.breakMinutes ?? 0), 0))),
          total(hours(sum((day) => day.actualMinutes))),
          total(hours(sum((day) => day.targetMinutes ?? 0))),
          total(signed(sum((day) => day.ledgerMinutes), hours)),
          { text: "" },
        ],
      ],
    },
    layout: {
      hLineWidth: (index, node) => (index === (node.table.body.length - 1) || index === node.table.body.length ? 1 : 0.4),
      vLineWidth: () => 0,
      hLineColor: (index, node) => (index >= node.table.body.length - 1 ? NAVY : LINE),
      paddingTop: () => 2.4,
      paddingBottom: () => 2.4,
      paddingLeft: () => 4,
      paddingRight: () => 4,
    },
  };
}

function figure(label: string, value: string): Content {
  return { stack: [{ text: label, fontSize: 7.5, color: MUTED }, { text: value, fontSize: 13, bold: true, color: NAVY, margin: [0, 2, 0, 0] }] };
}

export function buildReport({ summary, details, person }: ReportData): TDocumentDefinitions {
  const { from, to } = summary;
  const hours: Hours = (minutes) => formatHours(minutes, person.timeFormat);
  const byDate = new Map(summary.days.filter((day) => day.status !== "note").map((day) => [day.local_date, day]));
  const months = new Map<string, string[]>();
  for (const date of eachDay(from, to)) months.set(date.slice(0, 7), [...(months.get(date.slice(0, 7)) ?? []), date]);
  const period = isFullMonth(from, to) ? monthName(from) : longDate(from) + " – " + longDate(to);
  const created = longDate(todayIn(person.timezone));
  const provisional = summary.days.filter((day) => day.status === "open" || day.status === "missing").length;
  const counts = entryKinds.flatMap((kind) => {
    const count = summary.days.filter((day) => details.get(day.local_date)?.kind === kind && countsAsWorkday(kind, day.local_date, kind === "leave_unpaid" ? day.scheduledMinutes : day.targetMinutes)).reduce((sum, day) => sum + (details.get(day.local_date)?.halfDay ? 0.5 : 1), 0);
    return count ? [kindLabels[kind] + ": " + formatDays(count)] : [];
  });
  const standby = [...details.values()].filter((detail) => detail.standbyMinutes);
  const standbyText = standby.length ? "Bereitschaft: " + standby.length + (standby.length === 1 ? " Tag, " : " Tage, ") + hours(standby.reduce((sum, detail) => sum + detail.standbyMinutes, 0)) + " h\n" : "";
  const field = (label: string, value: string | null): Content => ({
    stack: [{ text: label, fontSize: 7.5, color: MUTED }, { text: value || "–", fontSize: 10, bold: true, margin: [0, 1.5, 0, 0] }],
  });

  return {
    pageSize: "A4",
    pageMargins: MARGINS,
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#1b2b3d" },
    info: { title: "Arbeitszeitnachweis " + period, author: person.name, creator: "Zeitlotse", producer: "Zeitlotse" },
    language: "de-DE",
    header: (page) => page === 1 ? null : {
      margin: [MARGINS[0], mm(9), MARGINS[2], 0], fontSize: 7.5, color: MUTED,
      columns: [{ text: "Arbeitszeitnachweis · " + period }, { text: person.name + (person.personnelNumber ? " · Personalnr. " + person.personnelNumber : ""), alignment: "right" }],
    },
    footer: (page, pages) => ({
      margin: [MARGINS[0], mm(4), MARGINS[2], 0], fontSize: 7.5, color: MUTED,
      columns: [{ text: "Erstellt mit Zeitlotse am " + created }, { text: "Seite " + page + " von " + pages, alignment: "right" }],
    }),
    content: [
      { text: "Arbeitszeitnachweis", fontSize: 19, bold: true, color: NAVY },
      { text: period, fontSize: 11, color: MUTED, margin: [0, 1, 0, 0] },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: CONTENT_WIDTH, y2: 0, lineWidth: 1.5, lineColor: NAVY }], margin: [0, 7, 0, 8] },
      { columns: [field("Name", person.name), field("Arbeitgeber", person.employer), field("Personalnummer", person.personnelNumber), field("Zeitausweisnummer", person.timeCardNumber)], columnGap: 10, margin: [0, 0, 0, 10] },
      ...[...months.values()].map((dates, index): Content => ({
        stack: [...(months.size > 1 ? [{ text: monthName(dates[0]), fontSize: 11, bold: true, color: NAVY, margin: [0, 0, 0, 4] } as Content] : []), monthTable(dates, byDate, details, hours)],
        ...(index ? { pageBreak: "before" as const } : {}),
      })),
      {
        unbreakable: true,
        margin: [0, 10, 0, 0],
        stack: [
          {
            columnGap: 10,
            columns: [
              figure("Ist im Zeitraum", hours(summary.totals.actualMinutes) + " h"),
              figure("Soll im Zeitraum", hours(summary.totals.targetMinutes) + " h"),
              figure("Gebuchter Saldo", signed(summary.totals.balanceMinutes, hours) + " h"),
              figure("Gleitzeitkonto am " + created, signed(summary.lifetimeBalanceMinutes, hours) + " h"),
            ],
          },
          { fontSize: 8, color: MUTED, margin: [0, 7, 0, 0], text: [
            ...(counts.length ? ["Arbeitstage nach Art: " + counts.join("  ·  ") + "\n"] : []),
            standbyText,
            provisional ? provisional + (provisional === 1 ? " Tag ist" : " Tage sind") + " noch nicht abgeschlossen, die Werte sind vorläufig. " : "",
            person.timeFormat === "decimal" ? "Dauern in Dezimalstunden: 7,50 h sind 7 Stunden und 30 Minuten." : "Alle Zeiten in Stunden und Minuten.",
          ] },
        ],
      },
    ],
  };
}

export const renderReport = (data: ReportData): Promise<Buffer> => pdfmake.createPdf(buildReport(data)).getBuffer();
