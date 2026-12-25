import { expect, it } from "vitest";
import { notificationEvents } from "./rules";
import { notificationMail } from "./texts";

it("contains links but no figures, and escapes them in HTML", () => {
  for (const event of notificationEvents) {
    const mail = notificationMail(event, "https://zeit.example.test/?a=1&b=2", "https://zeit.example.test/unsubscribe#abc.def");
    expect(mail.subject).toMatch(/^Zeitlotse – /);
    expect(mail.text).toContain("Abbestellen: https://zeit.example.test/unsubscribe#abc.def");
    expect(mail.html).toContain("?a=1&#38;b=2");
    expect((mail.subject + mail.text).replace(/https:\S+/g, "")).not.toMatch(/\d/);
  }
});
