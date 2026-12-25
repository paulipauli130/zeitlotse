import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";

const schema = z.object({ amountMinutes: z.number().int().min(-1000000).max(1000000), reason: z.string().trim().min(5).max(500) });

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return NextResponse.json({ error: "Bitte ganze Minuten und eine Begründung mit mindestens fünf Zeichen angeben." }, { status: 400 });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const entry = await client.query("INSERT INTO ledger_entries (user_id, workday_id, entry_type, amount_minutes, source_key) VALUES ($1,NULL,'manual_adjustment',$2,$3) RETURNING *", [session.user.id, parsed.data.amountMinutes, `account-adjustment:${crypto.randomUUID()}`]);
    await client.query("INSERT INTO audit_events(user_id,actor_user_id,action,entity_type,entity_id,reason,details) VALUES($1,$1,'account.adjusted','ledger_entry',$2,$3,$4::jsonb)", [session.user.id, entry.rows[0].id, parsed.data.reason, JSON.stringify({ amountMinutes: parsed.data.amountMinutes })]);
    await client.query("COMMIT");
    return NextResponse.json(entry.rows[0], { status: 201 });
  } catch { await client.query("ROLLBACK"); return NextResponse.json({ error: "Gleitzeitkonto konnte nicht geändert werden." }, { status: 400 }); }
  finally { client.release(); }
}
