import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createUnsubscribeToken, readUnsubscribeToken, unsubscribeUrl } from "./unsubscribe";

const user = "11111111-2222-4333-8444-555555555555";
beforeEach(() => vi.stubEnv("AUTH_SECRET", "unit-test-secret-with-at-least-32-characters"));
afterEach(() => vi.unstubAllEnvs());

it("reads only its own unchanged tokens", () => {
  const token = createUnsubscribeToken(user, "balance");
  expect(readUnsubscribeToken(token)).toEqual({ userId: user, event: "balance" });
  const [payload, signature] = token.split(".");
  const other = Buffer.from("balance:99999999-2222-4333-8444-555555555555").toString("base64url");
  for (const forged of ["", ".", payload, payload + ".", other + "." + signature, payload + "." + signature.slice(0, -2), token + ".x"]) expect(readUnsubscribeToken(forged)).toBeNull();
  vi.stubEnv("AUTH_SECRET", "another-unit-test-secret-with-32-characters");
  expect(readUnsubscribeToken(token)).toBeNull();
});

it("keeps the token out of the part of the address that is sent to servers", () => {
  const url = new URL(unsubscribeUrl("https://zeit.example.test", user, "missing_day"));
  expect(url.pathname + url.search).toBe("/unsubscribe");
  expect(readUnsubscribeToken(url.hash.slice(1))).toEqual({ userId: user, event: "missing_day" });
});
