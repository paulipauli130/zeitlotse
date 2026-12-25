import nodemailer from "nodemailer";
import type { RenderedMail } from "@/lib/mail-layout";
import { MAIL_LOGO_CID, MAIL_LOGO_PNG } from "@/lib/mail-logo";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";

/** Mail servers repeat addresses in their answers, so only codes are kept and logged. */
export function errorCode(error: unknown): string {
  const { code, responseCode, name } = (error ?? {}) as { code?: unknown; responseCode?: unknown; name?: unknown };
  const text = [typeof code === "string" ? code : typeof name === "string" ? name : "UNKNOWN", typeof responseCode === "number" ? responseCode : ""].join(" ");
  return text.replace(/[^A-Za-z0-9_ ]/g, "").trim().slice(0, 60);
}

export async function sendMail(to: string, { subject, text, html }: RenderedMail, { timeoutMs, messageId }: { timeoutMs?: number; messageId?: string } = {}) {
  const smtp = await getRuntimeSmtpConfig();
  if (!smtp) throw new Error("SMTP ist nicht konfiguriert. Hinterlege die Zugangsdaten in der Administration.");
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    // Without direct TLS, STARTTLS is mandatory: credentials, reset links and codes must never
    // travel in clear text. Only a local relay may opt out explicitly.
    requireTLS: !smtp.secure && process.env.SMTP_ALLOW_PLAINTEXT !== "true",
    auth: { user: smtp.user, pass: smtp.password },
    ...(timeoutMs ? { connectionTimeout: timeoutMs, greetingTimeout: timeoutMs, socketTimeout: timeoutMs } : {}),
  });
  const message = {
    from: smtp.from, to, subject, text, html,
    attachments: [{ filename: "zeitlotse.png", content: Buffer.from(MAIL_LOGO_PNG, "base64"), contentType: "image/png", contentDisposition: "inline" as const, cid: MAIL_LOGO_CID }],
    ...(messageId ? { messageId } : {}),
  };
  try { await transport.sendMail(message); }
  catch (error) {
    // The original error names the recipient, and Better Auth logs whatever is thrown here.
    const { code, responseCode } = (error ?? {}) as { code?: string; responseCode?: number };
    throw Object.assign(new Error("E-Mail-Versand fehlgeschlagen: " + errorCode(error)), { code, responseCode });
  }
}

/** Tells the administrator what to correct, without repeating the server's answer. */
export function mailProblem(error: unknown): string {
  const { code, responseCode } = (error ?? {}) as { code?: string; responseCode?: number };
  if (code === "EAUTH") return "Der Mailserver hat Benutzername oder Passwort abgelehnt.";
  if (code === "ETLS") return "Der Mailserver bietet keine verschlüsselte Verbindung an. Prüfe Port und TLS-Einstellung.";
  if (code === "EDNS" || code === "ENOTFOUND") return "Der Mailserver wurde nicht gefunden. Prüfe die Serveradresse.";
  if (code === "ESOCKET" || code === "ECONNECTION" || code === "ETIMEDOUT") return "Der Mailserver ist nicht erreichbar. Prüfe Adresse, Port und TLS-Einstellung.";
  if (code === "EENVELOPE" || code === "EMESSAGE" || (responseCode ?? 0) >= 500) return "Der Mailserver hat die Nachricht abgelehnt. Prüfe die Absenderadresse.";
  return "Die Testmail konnte nicht verschickt werden. Prüfe die Angaben zum Mailserver.";
}
