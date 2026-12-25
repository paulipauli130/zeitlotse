import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db-pool";
import { hashPassword } from "@/lib/password";

export { pool };
export const ORIGIN = "http://localhost:3180";
export const PASSWORD = "Integrationstest-Passwort-1";
export const mails = (globalThis as unknown as { __testMails: Array<{ to: string; text: string; options: Record<string, unknown> }> }).__testMails;
const context = (globalThis as unknown as { __testContext: { headers: Headers } }).__testContext;

export type TestUser = { id: string; email: string; cookie: string };

export async function authRequest(path: string, body?: unknown, options: { cookie?: string; ip?: string; method?: string } = {}) {
  const response = await auth.handler(new Request(ORIGIN + "/api/auth" + path, {
    method: options.method ?? "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      // A fresh IP per request keeps the per-IP limits out of tests that do not target them.
      "X-Forwarded-For": options.ip ?? `10.${rand()}.${rand()}.${rand()}`,
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: mergeCookies(options.cookie, response.headers.getSetCookie()) };
}

const rand = () => Math.floor(Math.random() * 254) + 1;

function mergeCookies(current: string | undefined, updates: string[]): string {
  const jar = new Map((current ? current.split("; ") : []).map((item) => [item.slice(0, item.indexOf("=")), item]));
  for (const update of updates) {
    const pair = update.split(";", 1)[0];
    const name = pair.slice(0, pair.indexOf("="));
    if (/max-age=0/i.test(update)) jar.delete(name);
    else jar.set(name, pair);
  }
  return [...jar.values()].join("; ");
}

export async function createUser(options: { role?: "admin" | "user"; schedule?: boolean } = {}): Promise<TestUser> {
  const id = randomUUID();
  const email = id + "@example.test";
  await pool.query("INSERT INTO app_users (id, name, email, email_verified, role) VALUES ($1, 'Test Person', $2, true, $3)", [id, email, options.role ?? "user"]);
  await pool.query("INSERT INTO account (id, account_id, provider_id, user_id, password) VALUES ($1, $2, 'credential', $3, $4)", [id, id, id, await hashPassword(PASSWORD)]);
  if (options.schedule !== false) {
    await pool.query(
      `INSERT INTO work_schedules (user_id, name, valid_from, monday_minutes, tuesday_minutes, wednesday_minutes, thursday_minutes, friday_minutes, saturday_minutes, sunday_minutes)
       VALUES ($1, 'Standard', '2020-01-01', 480, 480, 480, 480, 480, 480, 480)`, [id]);
  }
  const login = await signIn(email);
  return { id, email, cookie: login.cookie };
}

export const signIn = (email: string, password = PASSWORD, ip?: string) => authRequest("/sign-in/email", { email, password }, { ip });

type Handler = (request: Request) => Promise<Response>;

/** Calls a route handler with the session of the given user. */
export async function call(handler: Handler | (() => Promise<Response>), user: TestUser | null, method: string, body?: unknown, query = "") {
  context.headers = new Headers(user ? { cookie: user.cookie } : {});
  const response = await (handler as Handler)(new Request(ORIGIN + "/api/v1/test" + query, {
    method,
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }));
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/** Calendar date relative to today in the default account timezone. */
export function day(offset: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export const configureSmtp = () => pool.query(
  "INSERT INTO app_settings (key, value) VALUES ('smtp_host','mail.example.test'), ('smtp_user','mailer') ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
);
