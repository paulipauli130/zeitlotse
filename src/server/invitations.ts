import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "@/lib/db-pool";
import { renderMail } from "@/lib/mail-layout";
import { getAdminSettings } from "@/server/admin-settings";
import { sendMail } from "@/server/mail";

const DAYS = 7;
export const hashInvitation = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new link replaces the one sent before. */
export async function createInvitation(client: PoolClient, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await client.query(
    `INSERT INTO account_invitations (user_id, token_hash, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))
     ON CONFLICT (user_id) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
    [userId, hashInvitation(token), DAYS],
  );
  return token;
}

const base = () => (process.env.BETTER_AUTH_URL || "http://localhost:3180").replace(/\/$/, "");

export async function sendInvitation(userId: string, token: string) {
  const { email } = (await pool.query("SELECT email FROM app_users WHERE id = $1", [userId])).rows[0];
  const employer = (await getAdminSettings()).privacy.name;
  await sendMail(email, renderMail({
    subject: "Dein Zugang zur Zeiterfassung", title: "Willkommen bei Zeitlotse",
    text: [
      employer + " hat für dich ein Konto zur Arbeitszeiterfassung angelegt. Lege ein Passwort fest, dann kannst du stempeln.",
      "Die Administratoren dort sehen und verwalten deine Buchungen, Pausen, Salden, dein Arbeitszeitmodell sowie Urlaub und Abwesenheiten. Deine Notizen sehen sie nicht. Jeder Zugriff wird protokolliert und ist für dich sichtbar.",
    ],
    action: { label: "Passwort festlegen", url: base() + "/invitation?token=" + token },
    note: "Der Link gilt " + DAYS + " Tage. Danach kann dein Arbeitgeber dir einen neuen schicken.",
    noteLink: { label: "Datenschutzhinweise", url: base() + "/privacy" },
  }), { timeoutMs: 15_000 });
}
