import { postRoute, withUserTransaction } from "@/server/api";
import { enterHolidays, loadHolidays } from "@/server/employer-changes";

export const runtime = "nodejs";

export const POST = postRoute(enterHolidays.options, async ({ userId, value }) => {
  // Only then is a transaction opened: no database connection waits for the external service.
  const loaded = await loadHolidays(value as Parameters<typeof loadHolidays>[0]);
  return withUserTransaction(userId, (client) => enterHolidays.handler({ client, userId, value: loaded }));
});
