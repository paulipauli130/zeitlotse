import { NextResponse } from "next/server";
import { headers } from "next/headers";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { recordServerDiagnostic } from "@/server/diagnostics";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";

export const NO_STORE = { "Cache-Control": "no-store, private" };

/** An expected failure with a message for the user. Everything else is logged and answered with 500. */
export class ApiError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
    this.name = "ApiError";
  }
}

export function serverError(userId: string, request: Request, error: unknown, message: string) {
  const requestId = recordServerDiagnostic(userId, request, error);
  return NextResponse.json({ error: message, requestId }, { status: 500, headers: { ...NO_STORE, "X-Request-ID": requestId } });
}

/** Runs the work in one transaction that holds the user row, so writes of one account never interleave. */
export async function withUserTransaction<T>(userId: string, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    // Always the first lock: a single order for all routes rules out deadlocks.
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [userId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((rollbackError: Error) => { broken = rollbackError; });
    throw error;
  } finally {
    client.release(broken);
  }
}

type WriteContext<T> = { client: PoolClient; userId: string; value: T };
type WriteResult = { body: unknown; status?: number };

/** Origin, session, validation, then the handler inside a transaction. */
export function writeRoute<S extends z.ZodType>(
  options: { schema: S; invalid: string; failed: string },
  handler: (context: WriteContext<z.infer<S>>) => Promise<WriteResult>,
) {
  return async (request: Request): Promise<Response> => {
    if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    const parsed = options.schema.safeParse(await readJson(request));
    if (!parsed.success) return NextResponse.json({ error: options.invalid, details: parsed.error.issues.map(({ path, message }) => ({ path, message })) }, { status: 400 });
    const userId = session.user.id;
    try {
      const { body, status } = await withUserTransaction(userId, (client) => handler({ client, userId, value: parsed.data }));
      return NextResponse.json(body, { status: status ?? 200 });
    } catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
      return serverError(userId, request, error, options.failed);
    }
  };
}

/** Session check and error handling for reads. Anything but a Response is sent as JSON. Results are always limited to the returned user id. */
export function readRoute(failed: string, handler: (context: { userId: string; query: URLSearchParams }) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    try {
      const body = await handler({ userId: session.user.id, query: new URL(request.url).searchParams });
      if (body instanceof Response) return body;
      return NextResponse.json(body, { headers: NO_STORE });
    } catch (error) {
      if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status, headers: NO_STORE });
      return serverError(session.user.id, request, error, failed);
    }
  };
}

type AuditEvent = { action: string; entityType: string; entityId?: string | null; reason?: string; details?: Record<string, unknown> };

/** Writes the audit entry in the same transaction as the change itself. */
export async function audit(client: PoolClient, userId: string, event: AuditEvent) {
  await client.query(
    "INSERT INTO audit_events (user_id, actor_user_id, action, entity_type, entity_id, reason, details) VALUES ($1, $1, $2, $3, $4, $5, $6::jsonb)",
    [userId, event.action, event.entityType, event.entityId ?? null, event.reason ?? null, JSON.stringify(event.details ?? {})],
  );
}
