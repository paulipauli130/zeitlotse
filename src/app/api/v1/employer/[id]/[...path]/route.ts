import { NextResponse } from "next/server";
import { z } from "zod";
import * as absences from "@/app/api/v1/absences/route";
import * as adjustments from "@/app/api/v1/balance-adjustments/route";
import * as calendar from "@/app/api/v1/calendar/route";
import * as calendarImport from "@/app/api/v1/calendar/import/route";
import * as corrections from "@/app/api/v1/corrections/route";
import * as profile from "@/app/api/v1/profile/route";
import * as schoolDays from "@/app/api/v1/school-days/route";
import * as schoolTemplates from "@/app/api/v1/school-templates/route";
import * as generateSchoolDays from "@/app/api/v1/school-templates/generate/route";
import * as standbyDays from "@/app/api/v1/standby-days/route";
import * as summary from "@/app/api/v1/summary/route";
import * as summaryPdf from "@/app/api/v1/summary/pdf/route";
import * as summaryYear from "@/app/api/v1/summary/year/route";
import * as timeEntries from "@/app/api/v1/time-entries/manual/route";
import * as vacation from "@/app/api/v1/vacation/route";
import * as workSchedules from "@/app/api/v1/work-schedules/route";
import * as workdays from "@/app/api/v1/workdays/route";
import * as closeDay from "@/app/api/v1/workdays/close/route";
import { daysBetween } from "@/domain/time/calendar";
import { calendarDateSchema } from "@/lib/date-validation";
import { NO_STORE, writeRoute } from "@/server/api";
import { closeWorkdays } from "@/server/close-workday";
import { employerReadRoute as read, employerWriteRoute as write, only } from "@/server/employer-api";
import { changeProfile, enterHolidays, loadHolidays } from "@/server/employer-changes";
import type { YearSummary, Summary } from "@/app/reports/types";

export const runtime = "nodejs";

const closeRange = writeRoute({
  schema: z.object({ from: calendarDateSchema, to: calendarDateSchema }).refine(({ from, to }) => to >= from && daysBetween(from, to) <= 365),
  invalid: "Bitte wähle einen gültigen Zeitraum von höchstens einem Jahr.", failed: "Die Tage konnten nicht abgeschlossen werden. Es wurde nichts geändert.",
}, async ({ client, userId, value: { from, to } }) => ({ body: { success: true, ...await closeWorkdays(client, userId, from, to) } }));

const SCHEDULE = ["id", "name", "valid_from", "valid_until", "monday_minutes", "tuesday_minutes", "wednesday_minutes", "thursday_minutes", "friday_minutes", "saturday_minutes", "sunday_minutes"];
const dayFields = only(["local_date", "status", "targetMinutes", "scheduledMinutes", "actualMinutes", "balanceMinutes", "ledgerMinutes"]);
const entryFields = only(["id", "kind", "startsOn", "endsOn", "description", "creditMinutes", "durationMinutes", "status", "halfDay"]);
const stateFields = only(["date", "targetMinutes", "closed"]);

/**
 * Everything an administrator can reach in an assigned account, under the paths of the person's own routes.
 * What is missing here does not exist for the employer: notes, calendar links, notifications, sessions, the data export.
 */
const routes: Record<string, (request: Request, accountId: string) => Promise<Response>> = {
  "GET summary": read(summary.GET, { area: "summary", period: "range", view: (body) => {
    const { from, to, today, days, totals, lifetimeBalanceMinutes } = body as Summary;
    return { from, to, today, days: dayFields(days), totals, lifetimeBalanceMinutes, hints: [] };
  } }),
  "GET summary/year": read(summaryYear.GET, { area: "year", period: "year", view: (body) => {
    const { year, to, months, totals, lifetimeBalanceMinutes } = body as YearSummary;
    return { year, to, months, totals, lifetimeBalanceMinutes };
  } }),
  // A file; its handler leaves private texts out itself.
  "GET summary/pdf": read(summaryPdf.GET, { area: "pdf", period: "range", view: () => { throw new Error("Unerwartete Antwort"); } }),
  "GET calendar": read(calendar.GET, { area: "calendar", period: "range", view: (body) => {
    const { entries, days } = body as { entries: object[]; days: object[] };
    return { entries: entryFields(entries), days: stateFields(days) };
  } }),
  "GET vacation": read(vacation.GET, { area: "vacation", period: "year", view: only(["account"]) }),
  "GET balance-adjustments": read(adjustments.GET, { area: "adjustments", period: null, view: only(["id", "amount_minutes", "reason", "created_at"]) }),
  "GET work-schedules": read(workSchedules.GET, { area: "schedules", period: null, view: only(SCHEDULE) }),
  "GET school-templates": read(schoolTemplates.GET, { area: "calendar", period: null, view: only(["id", "weekday", "valid_from", "valid_until", "credit_minutes", "active"]) }),
  "GET time-entries/manual": read(timeEntries.GET, { area: "times", period: "range", view: only(["id", "entry_type", "starts_at", "ends_at", "source", "updated_at", "entered_by"]) }),
  "GET profile": read(profile.GET, { area: "profile", period: null, view: only(["id", "name", "email", "timezone", "federal_state", "employer", "personnel_number", "time_card_number", "minor_until"]) }),

  "PATCH profile": write(changeProfile, { undated: true }),
  "POST calendar": write(calendar.POST),
  "POST calendar/import": write(calendarImport.POST),
  "POST holidays/import": write(enterHolidays, { prepare: loadHolidays }),
  "PATCH absences": write(absences.PATCH),
  "DELETE absences": write(absences.DELETE),
  "PATCH school-days": write(schoolDays.PATCH),
  "DELETE school-days": write(schoolDays.DELETE),
  "PATCH standby-days": write(standbyDays.PATCH),
  "DELETE standby-days": write(standbyDays.DELETE),
  "POST school-templates": write(schoolTemplates.POST),
  "PATCH school-templates": write(schoolTemplates.PATCH),
  "DELETE school-templates": write(schoolTemplates.DELETE),
  "POST school-templates/generate": write(generateSchoolDays.POST),
  "POST vacation": write(vacation.POST),
  "POST work-schedules": write(workSchedules.POST),
  "PATCH work-schedules": write(workSchedules.PATCH),
  "DELETE work-schedules": write(workSchedules.DELETE),
  "POST time-entries/manual": write(timeEntries.POST, { reason: true }),
  "DELETE time-entries/manual": write(timeEntries.DELETE, { reason: true }),
  "POST workdays/close": write(closeDay.POST),
  "POST workdays/close-range": write(closeRange),
  "DELETE workdays": write(workdays.DELETE, { reason: true }),
  "POST corrections": write(corrections.POST, { reason: true }),
  "POST balance-adjustments": write(adjustments.POST, { reason: true, undated: true }),
};

async function handle(request: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  const { id, path } = await params;
  const key = request.method + " " + path.join("/");
  const route = Object.hasOwn(routes, key) ? routes[key] : null;
  return route ? route(request, id) : NextResponse.json({ error: "Diese Funktion gibt es für Arbeitgeber nicht." }, { status: 404, headers: NO_STORE });
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST };
