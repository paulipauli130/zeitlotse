import { expect, it } from "vitest";
import { renderMail } from "./mail-layout";

it("shows the same content as text and HTML, escapes it and loads nothing", () => {
  const { subject, text, html } = renderMail({ subject: "Test", title: "Titel", text: ["Eins & <b>zwei</b>"], code: { label: "Code", value: "123456" }, action: { label: "Öffnen", url: 'https://a.example/?x=1&y="' }, note: "Hinweis", noteLink: { label: "Weg", url: "https://a.example/#t" } });
  expect(subject).toBe("Zeitlotse – Test");
  expect(text).toBe('Eins & <b>zwei</b>\n\nCode: 123456\n\nÖffnen: https://a.example/?x=1&y="\n\nHinweis\nWeg: https://a.example/#t');
  expect(html).toContain("Eins &#38; &#60;b&#62;zwei");
  expect(html).toContain('href="https://a.example/?x=1&#38;y=&#34;"');
  expect(html.match(/src="[^"]*"/g)).toEqual(['src="cid:logo@zeitlotse"']);
  expect(html).not.toMatch(/<script|url\(|undefined/);
});
