import { z } from "zod";
import { pool } from "@/lib/auth";
import { addDays } from "@/domain/time/calendar";
import { offsetDateTimeSchema } from "@/lib/date-validation";
import { ApiError, audit, readRoute, writeRoute } from "@/server/api";
import { parseDateFilter } from "@/server/date-filter";
import { assertDaysOpen, ensureWorkday, localDateSpan, removeTimeEntries } from "@/server/workdays";

export const runtime = "nodejs";

const createSchema = z.object({
  entryType: z.enum(["work", "break"]),
  startsAt: offsetDateTimeSchema,
  endsAt: offsetDateTimeSchema,
  reason: z.string().trim().min(5).max(500),
  idempotencyKey: z.string().uuid(),
});
const idSchema = z.object({ id: z.string().uuid() });

const DAY_CLOSED = "Abgeschlossene Tage können nicht nachträglich verändert werden. Nutze dafür eine Gleitzeitkorrektur.";
const isFullMinute = (date: Date) => date.getTime() % 60_000 === 0;

export const GET = readRoute("Zeitbuchungen konnten nicht geladen werden.", async ({ userId, query, employer }) => {
  const { from, to } = parseDateFilter(query);
  return (await pool.query(
    `SELECT e.*, (SELECT a.details->>'actorName' FROM audit_events a WHERE a.user_id = $1 AND a.entity_id = e.id AND a.action = 'time_entry.manual_created' AND a.actor_user_id IS DISTINCT FROM a.user_id LIMIT 1) AS entered_by
     FROM time_entries e JOIN app_users u ON u.id = e.user_id
     WHERE e.user_id = $1
       AND ($2::date IS NULL OR COALESCE(e.ends_at, now()) > $2::date::timestamp AT TIME ZONE u.timezone)
       AND ($3::date IS NULL OR e.starts_at < ($3::date + 1)::timestamp AT TIME ZONE u.timezone)
       AND ($5::date IS NULL OR e.starts_at >= $5::date::timestamp AT TIME ZONE u.timezone)
     ORDER BY e.starts_at DESC LIMIT $4`,
    [userId, from, to, from ? 2000 : 100, employer?.from ?? null],
  )).rows;
});

export const DELETE = writeRoute({ schema: idSchema, invalid: "Ungültige Zeitbuchungs-ID.", failed: "Zeitbuchung konnte nicht gelöscht werden." }, async ({ client, userId, value }) => {
  const { removed, reopened } = await removeTimeEntries(client, userId, [value.id], "Zeitbuchung gelöscht");
  if (!removed.length) throw new ApiError("Zeitbuchung nicht gefunden.", 404);
  for (const entry of removed) {
    await audit(client, userId, { action: "time_entry.deleted", entityType: "time_entry", entityId: entry.id, details: { entryType: entry.entry_type, startsAt: entry.starts_at, endsAt: entry.ends_at } });
  }
  return { body: { success: true, removedEntries: removed.length, reopenedDates: reopened } };
});

export const POST = writeRoute({ schema: createSchema, invalid: "Ungültige Zeitbuchung.", failed: "Manuelle Zeitbuchung fehlgeschlagen." }, async ({ client, userId, value }) => {
  const startsAt = new Date(value.startsAt);
  const endsAt = new Date(value.endsAt);
  if (startsAt >= endsAt || !isFullMinute(startsAt) || !isFullMinute(endsAt)) throw new ApiError("Beginn und Ende müssen auf volle Minuten fallen; das Ende muss nach dem Beginn liegen.", 400);
  if (endsAt.getTime() > Date.now()) throw new ApiError("Manuelle Zeitbuchungen dürfen nicht in der Zukunft enden.", 400);
  if (endsAt.getTime() - startsAt.getTime() > 7 * 86_400_000) throw new ApiError("Eine manuelle Zeitbuchung darf höchstens sieben Tage umfassen.", 400);

  const existing = (await client.query("SELECT * FROM time_entries WHERE user_id = $1 AND idempotency_key = $2", [userId, value.idempotencyKey])).rows[0];
  if (existing) {
    if (existing.entry_type !== value.entryType || existing.starts_at.getTime() !== startsAt.getTime() || existing.ends_at?.getTime() !== endsAt.getTime()) throw new ApiError("Der Buchungsschlüssel wurde bereits für einen anderen Eintrag verwendet.");
    return { body: existing };
  }

  const span = await localDateSpan(client, userId, startsAt, endsAt);
  await assertDaysOpen(client, userId, span.from, span.to, DAY_CLOSED);
  const overlap = await client.query(
    "SELECT 1 FROM time_entries WHERE user_id = $1 AND entry_type = $2 AND starts_at < $4 AND COALESCE(ends_at, 'infinity') > $3 LIMIT 1",
    [userId, value.entryType, startsAt, endsAt],
  );
  if (overlap.rowCount) throw new ApiError(value.entryType === "work" ? "Die Arbeitszeit überschneidet sich mit einer bestehenden Arbeitszeit." : "Die Pause überschneidet sich mit einer bestehenden Pause.");

  let workdayId = (await ensureWorkday(client, userId, span.from)).id;
  for (let date = addDays(span.from, 1); date <= span.to; date = addDays(date, 1)) await ensureWorkday(client, userId, date);
  if (value.entryType === "break") {
    const parent = await client.query(
      "SELECT workday_id FROM time_entries WHERE user_id = $1 AND entry_type = 'work' AND starts_at <= $2 AND COALESCE(ends_at, 'infinity') >= $3 LIMIT 1",
      [userId, startsAt, endsAt],
    );
    if (!parent.rowCount) throw new ApiError("Eine manuelle Pause muss vollständig innerhalb einer Arbeitszeit liegen.");
    workdayId = parent.rows[0].workday_id;
  }

  const created = (await client.query(
    "INSERT INTO time_entries (user_id, workday_id, entry_type, starts_at, ends_at, source, idempotency_key, note) VALUES ($1, $2, $3, $4, $5, 'manual', $6, $7) RETURNING *",
    [userId, workdayId, value.entryType, startsAt, endsAt, value.idempotencyKey, value.reason],
  )).rows[0];
  await audit(client, userId, { action: "time_entry.manual_created", entityType: "time_entry", entityId: created.id, reason: value.reason, details: { entryType: value.entryType, startsAt, endsAt } });
  return { body: created, status: 201 };
});
