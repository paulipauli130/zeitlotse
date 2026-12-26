import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type { PoolClient } from "pg";
import { z } from "zod";
import { refuseEmployerAccess, type Refusal } from "@/domain/employer/access";
import { auth, pool } from "@/lib/auth";
import { isValidCalendarDate } from "@/lib/date-validation";
import { ApiError, audit, NO_STORE, serverError, takeTurn, withTransaction, withUserTransaction, type EmployerView, type readRoute, type writeRoute } from "@/server/api";
import { actAs, getOperationMode, isSecured } from "@/server/employer";
import { confirmPassword } from "@/server/reauth";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";

export type Requester = { userId: string };
type Queryable = PoolClient | typeof pool;
type AccountRoute = (request: Request, accountId: string) => Promise<Response>;

const refusals: Record<Refusal, [message: string, status: number]> = {
  mode: ["Der Arbeitgebermodus ist nicht aktiv.", 403],
  role: ["Admin-Berechtigung erforderlich.", 403],
  security: ["Richte zuerst unter „Sicherheit“ die Mehrfaktor-Authentifizierung ein. Ein Passkey allein genügt nicht. Ohne zweiten Faktor bleiben die Daten der Mitarbeitenden gesperrt.", 403],
  target: ["Mitarbeitende Person nicht gefunden.", 404],
  day: ["Dieser Zeitraum liegt vor dem Tag der Zuordnung und ist privat.", 403],
};

async function requesterFacts(db: Queryable, userId: string) {
  const row = (await db.query("SELECT role, locked_at IS NOT NULL AS locked FROM app_users WHERE id = $1", [userId])).rows[0];
  return { mode: await getOperationMode(db), requester: { role: row?.role ?? "user", locked: row?.locked ?? true, secured: await isSecured(db, userId) } };
}

/** For lists that concern no single account. Pages and routes ask the same rule. */
export async function refuseEmployer(userId: string): Promise<string | null> {
  const refusal = refuseEmployerAccess({ ...await requesterFacts(pool, userId), target: { employerFrom: "0001-01-01", informed: true }, firstDay: null });
  return refusal && refusals[refusal][0];
}

/** Checks every condition and returns the first visible day. Unknown and private accounts get the same answer. */
export async function openAccount(db: Queryable, adminId: string, accountId: string, firstDay: string | null = null): Promise<EmployerView> {
  const row = z.string().uuid().safeParse(accountId).success
    ? (await db.query("SELECT employer_from, employer_informed_at FROM app_users WHERE id = $1", [accountId])).rows[0] : undefined;
  const refusal = refuseEmployerAccess({
    ...await requesterFacts(db, adminId), firstDay,
    target: row ? { employerFrom: row.employer_from, informed: Boolean(row.employer_informed_at) } : null,
  });
  if (refusal) throw new ApiError(...refusals[refusal]);
  return { from: row.employer_from };
}

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** Session and errors around every employer request. The rule itself is checked by the work. */
export async function asAdmin(request: Request, failed: string, work: (admin: Requester) => Promise<unknown>): Promise<Response> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return json({ error: "Nicht angemeldet." }, 401);
  const userId = session.user.id;
  try {
    const body = await takeTurn(userId, () => work({ userId }));
    return body instanceof Response ? body : json(body);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status);
    return serverError(userId, request, error, failed);
  }
}

/** Keeps only the listed fields, so a column added later stays hidden until someone decides about it. */
export const only = (keys: string[]) => (body: unknown) => {
  const pick = (row: object) => Object.fromEntries(Object.entries(row).filter(([key]) => keys.includes(key)));
  return Array.isArray(body) ? body.map(pick) : pick(body as object);
};

type ReadOptions = {
  /** Named in the log the person reads. */
  area: string;
  /** What the query is limited by; `null` when the data has no period of its own. */
  period: "range" | "year" | null;
  /** The fields the employer may see. */
  view: (body: unknown) => unknown;
};

/**
 * Runs an existing read for an assigned account. Rights and log share one transaction, and the data is only
 * loaded once that is committed: without a log entry there is no answer.
 */
export function employerReadRoute(own: Pick<ReturnType<typeof readRoute>, "failed" | "handler">, { area, period, view }: ReadOptions): AccountRoute {
  return (request, accountId) => asAdmin(request, own.failed, async (admin) => {
    const query = new URL(request.url).searchParams;
    const employer = await withTransaction(async (client) => {
      const opened = await openAccount(client, admin.userId, accountId);
      const [from, to, year] = [query.get("from"), query.get("to"), query.get("year")];
      if (from && !isValidCalendarDate(from) || to && !isValidCalendarDate(to) || year && !/^\d{4}$/.test(year)) throw new ApiError("Bitte einen gültigen Zeitraum angeben.", 400);
      if (period && ((to && to < opened.from) || (year && year < opened.from.slice(0, 4)))) throw new ApiError(...refusals.day);
      if (period === "range" && (!from || from < opened.from)) query.set("from", opened.from);
      await actAs(client, admin.userId);
      await audit(client, accountId, { action: "employer.viewed", entityType: area, details: period === "range" ? { from: query.get("from"), to } : year ? { year } : {} });
      return opened;
    });
    const body = await own.handler({ userId: accountId, query, employer });
    return body instanceof Response ? body : view(body);
  });
}

const envelope = z.object({ currentPassword: z.string().min(1).max(128), changeReason: z.string().trim().max(500).optional() });

/** What a write may answer; stored rows can contain private texts. */
const answer = only(["success", "repeated", "created", "dates", "skipped", "reopenedDates", "remainingWork", "removedEntries"]);

/** First day a request touches: from its own dates, and from the record it names. */
async function firstDayOf(client: PoolClient, accountId: string, value: unknown): Promise<string | null> {
  const { id, localDate, startsOn, from, validFrom, startsAt, year, items } = value as Record<string, string | undefined> & { items?: Array<{ startsOn: string }> };
  const days = [localDate, startsOn, from, validFrom, ...(items ?? []).map((item) => item.startsOn), year && year + "-12-31"];
  const stored = (await client.query(
    `SELECT min(day) AS day FROM (
       SELECT starts_on AS day FROM absences WHERE user_id = $1 AND id = $2
       UNION ALL SELECT local_date FROM school_days WHERE user_id = $1 AND id = $2
       UNION ALL SELECT local_date FROM standby_days WHERE user_id = $1 AND id = $2
       UNION ALL SELECT valid_from FROM work_schedules WHERE user_id = $1 AND id = $2
       UNION ALL SELECT valid_from FROM school_day_templates WHERE user_id = $1 AND id = $2
       UNION ALL SELECT (e.starts_at AT TIME ZONE u.timezone)::date FROM time_entries e JOIN app_users u ON u.id = e.user_id WHERE e.user_id = $1 AND e.id = $2
       UNION ALL SELECT ($3::timestamptz AT TIME ZONE timezone)::date FROM app_users WHERE id = $1
     ) found`,
    [accountId, id ?? null, startsAt ?? null],
  )).rows[0].day as string | null;
  return [...days, stored].filter((day): day is string => Boolean(day)).sort()[0] ?? null;
}

type EmployerWriteOptions = {
  /** Changes recorded times, closed days or the balance, so the person is owed a reason. Reopened days ask for one anyway. */
  reason?: true;
  /** Concerns no day, e.g. the personnel number. Otherwise a request without a day is refused. */
  undated?: true;
  /** Work that must not hold a transaction, e.g. a call to another server. Its result goes to the handler. */
  prepare?: (value: never) => Promise<unknown>;
};

/** Runs an existing change for an assigned account, with the administrator's password, in one transaction with its log. */
export function employerWriteRoute(own: Pick<ReturnType<typeof writeRoute>, "options" | "handler">, { reason, undated, prepare }: EmployerWriteOptions = {}): AccountRoute {
  return (request, accountId) => {
    if (!isTrustedRequestOrigin(request)) return Promise.resolve(json({ error: "Ungültiger Request-Ursprung." }, 403));
    return asAdmin(request, own.options.failed, async (admin) => {
      // Before the password, so that nobody learns through it whether it was right.
      await openAccount(pool, admin.userId, accountId);
      const body = await readJson(request, own.options.maxBytes);
      const [outer, inner] = [envelope.safeParse(body), own.options.schema.safeParse(body)];
      if (!outer.success) throw new ApiError("Bitte bestätige die Änderung mit deinem Passwort.", 400);
      if (!inner.success) throw new ApiError(own.options.invalid, 400);
      const confirmed = await confirmPassword(admin.userId, outer.data.currentPassword);
      if (confirmed === "blocked") throw new ApiError("Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut.", 429);
      if (confirmed === "invalid") throw new ApiError("Das aktuelle Passwort ist falsch.", 403);
      const value = (prepare ? await prepare(inner.data as never) : inner.data) as { reason?: string };
      const given = value.reason || outer.data.changeReason || "";
      return withUserTransaction(accountId, async (client) => {
        const firstDay = await firstDayOf(client, accountId, value);
        const employer = await openAccount(client, admin.userId, accountId, firstDay);
        // An unknown record names no day; a route that forgot to say so must not slip through either.
        if (!firstDay && !undated) throw new ApiError("Eintrag nicht gefunden.", 404);
        await actAs(client, admin.userId, given);
        const result = await own.handler({ client, userId: accountId, value, employer });
        const reopened = (result.body as { reopenedDates?: string[] }).reopenedDates?.length;
        if ((reason || reopened) && given.length < 5) throw new ApiError("Bitte gib eine Begründung mit mindestens fünf Zeichen an. Die Person sieht sie in ihrem Protokoll.", 400);
        return json(answer(result.body), result.status);
      });
    });
  };
}
