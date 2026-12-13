import { afterEach, describe, expect, it } from "vitest";
import { isTrustedRequestOrigin } from "./security";

const originalBaseUrl = process.env.BETTER_AUTH_URL;
const originalTrustedOrigins = process.env.TRUSTED_ORIGINS;

afterEach(() => {
  if (originalBaseUrl === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = originalBaseUrl;
  if (originalTrustedOrigins === undefined) delete process.env.TRUSTED_ORIGINS;
  else process.env.TRUSTED_ORIGINS = originalTrustedOrigins;
});

describe("trusted origin validation", () => {
  it("allows the configured application origin", () => {
    process.env.BETTER_AUTH_URL = "https://zeit.example";
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST", headers: { origin: "https://zeit.example" } }))).toBe(true);
  });

  it("allows explicitly configured additional origins", () => {
    process.env.BETTER_AUTH_URL = "https://zeit.example";
    process.env.TRUSTED_ORIGINS = "https://app.example,https://admin.example";
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST", headers: { origin: "https://admin.example" } }))).toBe(true);
  });

  it("rejects foreign and opaque origins", () => {
    process.env.BETTER_AUTH_URL = "https://zeit.example";
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST", headers: { origin: "https://attacker.example" } }))).toBe(false);
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST", headers: { origin: "null" } }))).toBe(false);
  });

  it("rejects cross-site requests without an Origin header", () => {
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST", headers: { "sec-fetch-site": "cross-site" } }))).toBe(false);
  });

  it("rejects requests that omit both Origin and Fetch Metadata", () => {
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST" }))).toBe(false);
  });

  it("allows an explicitly same-origin request when Origin is omitted", () => {
    expect(isTrustedRequestOrigin(new Request("https://zeit.example/api/v1/clock", { method: "POST", headers: { "sec-fetch-site": "same-origin" } }))).toBe(true);
  });
});
