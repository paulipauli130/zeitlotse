import { readRoute } from "@/server/api";
import { loadSummary, parseReportRange } from "@/server/summary";

export const runtime = "nodejs";

export const GET = readRoute("Auswertung konnte aufgrund eines Serverfehlers nicht geladen werden.", async ({ userId, query, employer }) => {
  const { from, to } = parseReportRange(query);
  return loadSummary(userId, from, to, employer);
});
