import { inspect } from "node:util";
import nodemailer from "nodemailer";
import { expect, it, vi } from "vitest";
import { renderMail } from "@/lib/mail-layout";
import { MAIL_LOGO_CID, MAIL_LOGO_PNG } from "@/lib/mail-logo";
import { sendMail } from "./mail";

vi.mock("@/server/admin-settings", () => ({
  getRuntimeSmtpConfig: async () => ({ host: "mail.example", port: 587, secure: false, user: "u", password: "p", from: "Zeitlotse <a@example.test>" }),
}));

it("puts the logo the layout refers to into the mail", async () => {
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const send = vi.spyOn(transport, "sendMail");
  vi.spyOn(nodemailer, "createTransport").mockReturnValue(transport as never);
  await sendMail("b@example.test", renderMail({ subject: "Test", title: "Titel", text: ["Text"] }));
  const { message } = await (send.mock.results[0].value as Promise<{ message: Buffer }>);
  const raw = message.toString();
  expect(raw).toContain("multipart/related");
  expect(raw).toContain(`Content-ID: <${MAIL_LOGO_CID}>`);
  expect(raw).toContain("Content-Disposition: inline");
  expect(raw.replace(/\r?\n/g, "")).toContain(MAIL_LOGO_PNG);
});

it("throws only the code of a failure, never the address", async () => {
  const rejected = Object.assign(new Error("550 <b@example.test> unknown user"), { code: "EENVELOPE", responseCode: 550, rejected: ["b@example.test"] });
  vi.spyOn(nodemailer, "createTransport").mockReturnValue({ sendMail: async () => { throw rejected; } } as never);
  const error = await sendMail("b@example.test", renderMail({ subject: "Test", title: "Titel", text: ["Text"] })).catch((reason: unknown) => reason);
  expect(error).toMatchObject({ message: "E-Mail-Versand fehlgeschlagen: EENVELOPE 550", code: "EENVELOPE", responseCode: 550 });
  expect(inspect(error)).not.toContain("example.test");
});
