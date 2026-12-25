import { afterAll, vi } from "vitest";

process.env.DATABASE_URL = process.env.ZEITLOTSE_TEST_DATABASE_URL;
process.env.AUTH_SECRET = "integration-test-secret-with-more-than-32-characters";
process.env.BETTER_AUTH_URL = "http://localhost:3180";
process.env.WEBAUTHN_RP_ID = "localhost";

const context = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => context.headers }));
(globalThis as { __testContext?: typeof context }).__testContext = context;

const mails = vi.hoisted(() => [] as Array<{ to: string; text: string; options: Record<string, unknown> }>);
vi.mock("nodemailer", () => ({
  default: {
    createTransport: (options: Record<string, unknown>) => ({
      sendMail: async (mail: { to: string; text: string }) => { mails.push({ to: mail.to, text: mail.text, options }); },
    }),
  },
}));
(globalThis as { __testMails?: typeof mails }).__testMails = mails;

afterAll(async () => {
  const { pool } = await import("@/lib/db-pool");
  await pool.end();
});
