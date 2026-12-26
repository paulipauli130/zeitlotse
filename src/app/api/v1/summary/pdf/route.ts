import { NO_STORE, readRoute } from "@/server/api";
import { loadDayDetails, loadPerson } from "@/server/report-details";
import { renderReport, reportFileName } from "@/server/report-pdf";
import { loadSummary, parseReportRange } from "@/server/summary";

export const runtime = "nodejs";

export const GET = readRoute("PDF konnte nicht erstellt werden.", async ({ userId, query, employer }) => {
  const { from, to } = parseReportRange(query);
  const [summary, details, person] = await Promise.all([loadSummary(userId, from, to, employer), loadDayDetails(userId, from, to, employer), loadPerson(userId)]);
  const pdf = await renderReport({ summary, details, person });
  return new Response(new Uint8Array(pdf), {
    headers: { ...NO_STORE, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${reportFileName(summary)}"` },
  });
});
