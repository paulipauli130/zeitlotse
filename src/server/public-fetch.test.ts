import { describe, expect, it } from "vitest";
import { fetchPublicText, isPublicAddress, parsePublicUrl } from "./public-fetch";

describe("fetching addresses entered by users", () => {
  it("recognises addresses outside the public internet", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.18.0.2", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "ff02::1", "localhost", ""]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    for (const address of ["1.1.1.1", "172.32.0.1", "93.184.216.34", "2606:4700:4700::1111", "2a00:1450:4001:80b::200e"]) expect(isPublicAddress(address), address).toBe(true);
  });

  it("accepts only https and webcal addresses with a public name", () => {
    expect(parsePublicUrl(" webcal://example.com/a.ics?key=1#x ")?.href).toBe("https://example.com/a.ics?key=1");
    for (const address of ["http://example.com/a.ics", "https://127.0.0.1/a", "https://2130706433/a", "https://0x7f.1/a", "https://[::1]/a", "https://db/a", "https://example.com:5432/a", "https://user:pw@example.com/a", "file:///etc/passwd", "text"]) {
      expect(parsePublicUrl(address), address).toBeNull();
    }
  });

  it("refuses a name that resolves to an internal address", async () => {
    await expect(fetchPublicText("https://localhost.localdomain/a.ics", 1000)).rejects.toThrow();
    await expect(fetchPublicText("http://example.com/a.ics", 1000)).rejects.toThrow("ADDRESS_NOT_ALLOWED");
  });
});
