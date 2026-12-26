import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readShortcut, withShortcut } from "./shortcut";

it("keeps known shortcuts only", () => {
  expect(withShortcut("/login", readShortcut("kommen"))).toBe("/login?stempeln=kommen");
  for (const value of [undefined, null, "", "Kommen", "constructor", "//example.com", ["kommen"]]) expect(withShortcut("/", readShortcut(value))).toBe("/");
});

it("matches the addresses in the manifest", () => {
  const { shortcuts } = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
  expect(shortcuts.map((shortcut: { url: string }) => shortcut.url)).toEqual([withShortcut("/", "kommen"), withShortcut("/", "gehen")]);
});
