import { MAIL_LOGO_CID } from "./mail-logo";

export type MailContent = {
  subject: string;
  title: string;
  text: string[];
  /** A one-time code, shown large. */
  code?: { label: string; value: string };
  action?: { label: string; url: string };
  /** Small print below the card, with an optional link. */
  note?: string;
  noteLink?: { label: string; url: string };
};
export type RenderedMail = { subject: string; text: string; html: string };

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => "&#" + char.charCodeAt(0) + ";");
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const table = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';

/**
 * The one look of all mails. Mail programs need tables and inline styles; the style block only adds
 * the dark view. The logo is attached by `sendMail`; nothing is loaded from a server, so opening a
 * mail tells nobody about it. Name and slogan are text and stay when a program hides images.
 */
export function renderMail({ subject, title, text, code, action, note, noteLink }: MailContent): RenderedMail {
  const paragraph = (content: string) => `<p class="text" style="margin:0 0 16px;${FONT};font-size:16px;line-height:1.6;color:#40546b">${escape(content)}</p>`;
  const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escape(subject)}</title>
<style>
:root { color-scheme: light dark; }
@media (max-width: 480px) { .head { padding: 20px 22px !important; } .cell { padding: 28px 22px !important; } .button { display: block !important; } }
@media (prefers-color-scheme: dark) {
  .page { background: #081321 !important; }
  .card { background: #101f32 !important; border-color: #2a3c52 !important; }
  .title { color: #e6edf6 !important; }
  .text { color: #b7c6d8 !important; }
  .code { background: #0b192a !important; border-color: #344a63 !important; color: #e6edf6 !important; }
  .note, .note a { color: #93a4b8 !important; }
}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:#f3f5f8">
<div style="display:none;max-height:0;overflow:hidden">${escape(text[0])}</div>
<table ${table} class="page" style="background:#f3f5f8"><tr><td align="center" style="padding:32px 16px">
<table ${table} style="max-width:520px">
<tr><td class="head" style="background:#0a1d37;border-radius:16px 16px 0 0;background-image:linear-gradient(135deg,#12365d,#071a33);border-bottom:4px solid #1677d2;padding:22px 32px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="padding-right:14px"><img src="cid:${MAIL_LOGO_CID}" width="52" height="52" alt="" style="display:block;border:0"></td>
<td style="${FONT};color:#ffffff"><span style="display:block;font-size:23px;line-height:1.2;font-weight:800;letter-spacing:-.04em">Zeitlotse</span><span style="display:block;margin-top:3px;font-size:13px;line-height:1.3;color:#b9cbe0">Deine Zeit. Dein Überblick.</span></td>
</tr></table>
</td></tr>
<tr><td class="card cell" style="background:#ffffff;border:1px solid #e4e9f0;border-top:0;border-radius:0 0 16px 16px;padding:32px">
<h1 class="title" style="margin:0 0 12px;${FONT};font-size:24px;line-height:1.3;font-weight:700;letter-spacing:-.02em;color:#10233f">${escape(title)}</h1>
${text.map(paragraph).join("\n")}
${code ? `<p class="code" style="margin:24px 0 8px;padding:18px 8px;background:#f3f8fc;border:1px solid #dce8f4;border-radius:12px;text-align:center;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#10233f">${escape(code.value)}</p>` : ""}
${action ? `<p style="margin:24px 0 4px"><a class="button" href="${escape(action.url)}" style="display:inline-block;padding:14px 26px;background:#1677d2;border-radius:10px;text-align:center;text-decoration:none;${FONT};font-size:16px;font-weight:600;color:#ffffff">${escape(action.label)}</a></p>` : ""}
</td></tr>
${note ? `<tr><td class="note" style="padding:20px 32px;text-align:center;${FONT};font-size:13px;line-height:1.6;color:#5b6b7d">${escape(note)}${noteLink ? `<br><a href="${escape(noteLink.url)}" style="color:#5b6b7d;text-decoration:underline">${escape(noteLink.label)}</a>` : ""}</td></tr>` : ""}
</table>
</td></tr></table>
</body>
</html>`;
  return {
    subject: "Zeitlotse – " + subject,
    text: [
      ...text,
      code && code.label + ": " + code.value,
      action && action.label + ": " + action.url,
      [note, noteLink && noteLink.label + ": " + noteLink.url].filter(Boolean).join("\n"),
    ].filter(Boolean).join("\n\n"),
    html,
  };
}
