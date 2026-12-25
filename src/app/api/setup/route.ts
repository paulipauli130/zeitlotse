import { DEFAULT_SCHEDULE_NAME } from "@/domain/schedule/week";
import { NextResponse } from "next/server";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { pool } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { isTrustedRequestOrigin } from "@/server/security";
import { readJson } from "@/server/request-body";
import { getAdminSettings } from "@/server/admin-settings";

export const runtime = "nodejs";

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().email().max(255),
  password: z.string().min(12).max(128),
  setupKey: z.string().min(32).max(256),
});

function matchesHash(candidate: string, expected: string): boolean {
  const a = Buffer.from(createHash("sha256").update(candidate).digest("hex"));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) {
    return NextResponse.json({ error: "Ungültiger Request-Ursprung." }, { status: 403 });
  }

  // Finished installations answer before reading the body or doing any expensive work.
  const initialized = await pool.query("SELECT 1 FROM app_users LIMIT 1");
  if (initialized.rowCount) return NextResponse.json({ error: "Die Ersteinrichtung wurde bereits abgeschlossen." }, { status: 409 });

  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Ungültige Ersteinrichtung.", details: parsed.error.flatten() }, { status: 400 });
  }

  const { name, email, password, setupKey } = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(72420261213)");

    const existing = await client.query("SELECT 1 FROM app_users LIMIT 1");
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Die Ersteinrichtung wurde bereits abgeschlossen." }, { status: 409 });
    }

    const key = await client.query(
      "SELECT token_hash FROM installation_bootstrap WHERE id = 1 AND consumed_at IS NULL FOR UPDATE",
    );
    const expectedHash = key.rows[0]?.token_hash as string | undefined;
    if (!expectedHash || !matchesHash(setupKey, expectedHash)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Der Admin-Einrichtungsschlüssel ist ungültig oder wurde bereits verwendet." }, { status: 403 });
    }

    const passwordHash = await hashPassword(password);
    const userId = randomUUID();
    const timezone = (await getAdminSettings()).defaultTimezone;
    const inserted = await client.query(
      `INSERT INTO app_users (id, name, email, timezone, email_verified, role)
       VALUES ($1, $2, $3, $4, true, 'admin')
       RETURNING id, name, email, role, email_verified`,
      [userId, name, normalizedEmail, timezone],
    );

    await client.query(
      `INSERT INTO "account" (id, account_id, provider_id, user_id, password)
       VALUES ($1, $2, 'credential', $3, $4)`,
      [userId, userId, userId, passwordHash],
    );

    await client.query(
      `INSERT INTO work_schedules
       (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes)
       SELECT $1, $2, (now() AT TIME ZONE timezone)::date, 480, 480, 480, 480, 480
       FROM app_users WHERE id = $1 ON CONFLICT (user_id, valid_from) DO NOTHING`,
      [userId, DEFAULT_SCHEDULE_NAME],
    );

    await client.query(
      "UPDATE installation_bootstrap SET consumed_at = now(), consumed_by = $1 WHERE id = 1 AND consumed_at IS NULL",
      [userId],
    );
    await client.query("COMMIT");

    return NextResponse.json({
      success: true,
      admin: inserted.rows[0],
      emailVerificationRequired: false,
      message: "Admin-Konto erstellt und über den einmaligen Installationsschlüssel bestätigt. Melde dich an und richte SMTP in der Administration ein.",
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("[Zeitlotse] Ersteinrichtung fehlgeschlagen:", error instanceof Error ? error.message : error);
    const code = error instanceof Error ? error.message : "";
    if (code.includes("duplicate key") || code.includes("unique constraint")) {
      return NextResponse.json({ error: "Für diese E-Mail-Adresse existiert bereits ein Konto." }, { status: 409 });
    }
    return NextResponse.json({ error: "Admin-Konto konnte nicht erstellt werden." }, { status: 500 });
  } finally {
    client.release();
  }
}
