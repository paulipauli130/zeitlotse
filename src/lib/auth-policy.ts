import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { pool } from "@/lib/db-pool";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { getEmployerStatus, isManaged } from "@/server/employer";
import { hasRecentConfirmation } from "@/server/confirmation";

const FIFTEEN_MINUTES = 15 * 60_000;
/** Failed password logins per account, independent of the client IP. Passkeys stay available. */
const passwordFailures = new AttemptLimiter(20, FIFTEEN_MINUTES);
/** E-mail codes per account. Each code allows five guesses, so this also bounds OTP guessing. */
const emailCodes = new AttemptLimiter(5, FIFTEEN_MINUTES);

const EMAIL_CODE_PATHS = new Set(["/two-factor/send-otp", "/two-factor/verify-otp"]);
const MFA_CHANGE_PATHS = new Set(["/two-factor/enable", "/two-factor/verify-totp", "/two-factor/verify-otp", "/two-factor/disable"]);

const PASSKEY_REGISTRATION_PATHS = new Set(["/passkey/generate-register-options", "/passkey/verify-registration"]);

export async function hasVerifiedTotp(userId: string): Promise<boolean> {
  const result = await pool.query("SELECT 1 FROM two_factor WHERE user_id = $1 AND verified", [userId]);
  return Boolean(result.rowCount);
}

function accountKey(body: unknown): string | null {
  const email = body && typeof body === "object" ? (body as { email?: unknown }).email : undefined;
  return typeof email === "string" ? email.trim().toLowerCase().slice(0, 320) : null;
}

/** Must be registered after the two-factor plugin, because it narrows that plugin's response. */
export function authPolicy() {
  return {
    id: "zeitlotse-policy",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const key = accountKey(ctx.body);
            if (key && passwordFailures.isBlocked(key)) {
              throw new APIError("TOO_MANY_REQUESTS", { message: "Zu viele fehlgeschlagene Anmeldungen für dieses Konto. Versuche es in 15 Minuten erneut oder nutze einen Passkey." });
            }
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/sign-up/email" || ctx.path === "/update-user",
          handler: createAuthMiddleware(async (ctx) => {
            const { name, image, email } = (ctx.body ?? {}) as Record<string, unknown>;
            if (name !== undefined && (typeof name !== "string" || name.trim().length < 2 || name.length > 100 || /\p{C}/u.test(name))) throw new APIError("BAD_REQUEST", { message: "Der Name muss 2 bis 100 Zeichen lang sein und darf keine Steuerzeichen enthalten." });
            if (typeof email === "string" && email.length > 255) throw new APIError("BAD_REQUEST", { message: "Die E-Mail-Adresse ist zu lang." });
            if (typeof image === "string" && image.length > 0) throw new APIError("BAD_REQUEST", { message: "Profilbilder werden nicht unterstützt." });
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/update-user",
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session && await isManaged(session.user.id)) throw new APIError("FORBIDDEN", { message: "Dein Arbeitgeber verwaltet deinen Namen. Änderungen nimmt er vor." });
          }),
        },
        {
          // Without it, whoever knows the password could set up their own second factor and see the staff's data.
          matcher: (ctx) => ctx.path === "/two-factor/disable",
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            const status = session && await getEmployerStatus(session.user.id);
            if (status?.admin && status.mode === "employer") throw new APIError("FORBIDDEN", { message: "Im Arbeitgebermodus brauchen Administratoren einen zweiten Faktor. Er lässt sich deshalb nicht abschalten." });
          }),
        },
        {
          // A passkey outlives a password change, so a stolen session alone must not be able to add one.
          matcher: (ctx) => PASSKEY_REGISTRATION_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session && !hasRecentConfirmation(session.session.id)) throw new APIError("FORBIDDEN", { message: "Bitte bestätige zuerst dein aktuelles Passwort." });
          }),
        },
        {
          // An authenticator app must not be bypassable with mailbox access alone.
          matcher: (ctx) => EMAIL_CODE_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const cookie = ctx.context.createAuthCookie("two_factor");
            const challenge = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
            if (!challenge) return;
            const verification = await ctx.context.internalAdapter.findVerificationValue(challenge);
            if (!verification) return;
            if (await hasVerifiedTotp(verification.value)) {
              throw new APIError("FORBIDDEN", { message: "Für dieses Konto ist eine Authenticator-App eingerichtet. Verwende deren Code oder einen Recovery-Code." });
            }
            if (ctx.path !== "/two-factor/send-otp") return;
            if (emailCodes.isBlocked(verification.value)) {
              throw new APIError("TOO_MANY_REQUESTS", { message: "Zu viele E-Mail-Codes angefordert. Versuche es in 15 Minuten erneut." });
            }
            emailCodes.record(verification.value);
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const key = accountKey(ctx.body);
            const returned = ctx.context.returned as { twoFactorRedirect?: boolean; twoFactorMethods?: string[] } | APIError | undefined;
            if (returned instanceof APIError) {
              if (key && returned.statusCode === 401) passwordFailures.record(key);
              return;
            }
            if (key) passwordFailures.clear(key);
            if (returned?.twoFactorRedirect && returned.twoFactorMethods?.includes("totp")) {
              return ctx.json({ ...returned, twoFactorMethods: returned.twoFactorMethods.filter((method) => method !== "otp") });
            }
          }),
        },
        {
          // Sessions opened before an MFA change must not outlive it.
          matcher: (ctx) => MFA_CHANGE_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            if (ctx.context.returned instanceof APIError) return;
            const current = ctx.context.newSession;
            // Without a previous session cookie this is a login challenge, not a settings change.
            const previous = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
            if (!current || !previous) return;
            await pool.query("DELETE FROM session WHERE user_id = $1 AND token <> $2", [current.user.id, current.session.token]);
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
