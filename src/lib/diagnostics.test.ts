import { describe, expect, it } from "vitest";
import { sanitizeDiagnosticText } from "./diagnostics";

describe("sanitizeDiagnosticText", () => {
  it("redacts email addresses and bearer tokens", () => {
    const value = sanitizeDiagnosticText("User paul@example.com sent Bearer abc.def.ghi");
    expect(value).not.toContain("paul@example.com");
    expect(value).not.toContain("abc.def.ghi");
    expect(value).toContain("[redacted-email]");
    expect(value).toContain("Bearer [redacted]");
  });

  it("redacts credential-like values and URL query strings", () => {
    const value = sanitizeDiagnosticText("password=hunter2 token:secret https://example.test/api?token=abc");
    expect(value).not.toContain("hunter2");
    expect(value).not.toContain("token:secret");
    expect(value).not.toContain("?token=abc");
  });

  it("limits very long diagnostic text", () => {
    expect(sanitizeDiagnosticText("x".repeat(9_000))).toHaveLength(8_000);
  });
});
