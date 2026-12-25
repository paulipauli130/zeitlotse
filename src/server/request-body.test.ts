import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES, readJson } from "./request-body";

const post = (body: BodyInit) => new Request("http://localhost/", { method: "POST", body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);

describe("readJson", () => {
  it("parses a normal body", async () => {
    await expect(readJson(post('{"a":"ä"}'))).resolves.toEqual({ a: "ä" });
  });

  it("returns null for invalid and empty bodies", async () => {
    await expect(readJson(post("{"))).resolves.toBeNull();
    await expect(readJson(post(""))).resolves.toBeNull();
  });

  it("refuses text that PostgreSQL cannot store", async () => {
    await expect(readJson(post('{"a":"x\\u0000"}'))).resolves.toBeNull();
    await expect(readJson(post('{"a":"\\ud83d"}'))).resolves.toBeNull();
    await expect(readJson(post('{"a":"\\ud83d\\ude00 \\\\u0000"}'))).resolves.toEqual({ a: "😀 \\u0000" });
  });

  it("stops reading a streamed body without content-length at the limit", async () => {
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) { sent += 1; controller.enqueue(new Uint8Array(MAX_BODY_BYTES / 2).fill(32)); },
    });
    await expect(readJson(post(stream))).resolves.toBeNull();
    expect(sent).toBeLessThan(10);
  });
});
