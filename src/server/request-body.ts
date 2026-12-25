export const MAX_BODY_BYTES = 64 * 1024;

/** Reads a request body but stops as soon as it exceeds the limit. Returns null when it is too large. */
export async function readLimitedBody(request: Request | Response, maxBytes = MAX_BODY_BYTES): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") || 0) > maxBytes) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** PostgreSQL stores neither NUL characters nor halves of a surrogate pair. */
const UNSTORABLE = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/;

/** Parses a size-limited JSON body. Invalid or oversized bodies yield null and fail validation. */
export async function readJson(request: Request, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  try {
    const body = await readLimitedBody(request, maxBytes);
    const value: unknown = body ? JSON.parse(new TextDecoder().decode(body)) : null;
    return UNSTORABLE.test(JSON.stringify(value)) ? null : value;
  } catch {
    return null;
  }
}
