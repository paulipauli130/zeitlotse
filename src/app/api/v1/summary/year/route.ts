import { readRoute } from "@/server/api";
import { loadYear } from "@/server/year-summary";

export const runtime = "nodejs";

export const GET = readRoute("Jahresübersicht konnte nicht geladen werden.", ({ userId, query, employer }) => loadYear(userId, query.get("year"), employer));
