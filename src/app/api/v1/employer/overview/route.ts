import { pool } from "@/lib/auth";
import { ApiError, audit, withTransaction } from "@/server/api";
import { actAs } from "@/server/employer";
import { asAdmin, openAccount, refuseEmployer } from "@/server/employer-api";
import { loadDayDetails } from "@/server/report-details";
import { loadSummary, parseReportRange } from "@/server/summary";

export const runtime = "nodejs";

/** Figures of all employees for one period. Sickness appears only as "absent"; every person gets their own log entry. */
export const GET = (request: Request) => asAdmin(request, "Übersicht konnte nicht geladen werden.", async ({ userId }) => {
  const refusal = await refuseEmployer(userId);
  if (refusal) throw new ApiError(refusal, 403);
  const { from, to } = parseReportRange(new URL(request.url).searchParams);
  const visible = await withTransaction(async (client) => {
    await actAs(client, userId);
    const rows = (await client.query(
      `SELECT id, employer_from FROM app_users WHERE employer_from <= $1::date AND employer_informed_at IS NOT NULL ORDER BY id`, [to],
    )).rows as Array<{ id: string; employer_from: string }>;
    const opened = [];
    for (const { id, employer_from: first } of rows) {
      const start = first > from ? first : from;
      const employer = await openAccount(client, userId, id, start);
      await audit(client, id, { action: "employer.viewed", entityType: "overview", details: { from: start, to } });
      opened.push({ id, start, employer });
    }
    return opened;
  });
  const people = [];
  // shortcut: one person after the other, about 20 ms each; calculate all in one query from a few hundred people on.
  for (const { id, start, employer } of visible) {
    const summary = await loadSummary(id, start, to, employer);
    const today = summary.today >= employer.from ? (await loadDayDetails(id, summary.today, summary.today, employer)).get(summary.today) : undefined;
    const working = Boolean((await pool.query("SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND ends_at IS NULL", [id])).rowCount);
    people.push({
      id, from: start, ...summary.totals, lifetimeBalanceMinutes: summary.lifetimeBalanceMinutes,
      openDays: summary.days.filter((day) => day.status === "open" || day.status === "missing").length,
      today: working ? "working" : today?.kind && today.kind !== "standby" ? "absent" : null,
    });
  }
  return { from, to, people };
});
