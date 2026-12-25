import nodemailer from "nodemailer";
import type { RenderedMail } from "@/lib/mail-layout";
import { MAIL_LOGO_CID, MAIL_LOGO_PNG } from "@/lib/mail-logo";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";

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
  await transport.sendMail({
    from: smtp.from, to, subject, text, html,
    attachments: [{ filename: "zeitlotse.png", content: Buffer.from(MAIL_LOGO_PNG, "base64"), contentType: "image/png", contentDisposition: "inline", cid: MAIL_LOGO_CID }],
    ...(messageId ? { messageId } : {}),
  });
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
