import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { readLimitedBody } from "@/server/request-body";

export const runtime = "nodejs";
const handler = toNextJsHandler(auth);

export const GET = handler.GET;

export async function POST(request: Request) {
  const body = await readLimitedBody(request);
  if (!body) return Response.json({ message: "Die Anfrage ist zu groß." }, { status: 413 });
  return handler.POST(new Request(request.url, { method: "POST", headers: request.headers, ...(body.byteLength ? { body } : {}) }));
}
