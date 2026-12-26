import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { getAccountTimezone } from "@/server/account";
import { getAdminSettings } from "@/server/admin-settings";
import { getEmployerStatus } from "@/server/employer";
import { AssignmentClient } from "./assignment-client";

export const metadata = { title: "Dein Arbeitgeber – Zeitlotse" };

export default async function AssignmentPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const status = await getEmployerStatus(session.user.id);
  const kind = status.from && !status.informed ? "created" : status.requested ? "request" : null;
  if (!kind) redirect("/");
  const { privacy } = await getAdminSettings();
  return <AssignmentClient kind={kind} employer={privacy.name} contact={privacy.email} from={formatCalendarDate(status.from ?? todayIn(await getAccountTimezone(session.user.id)))} />;
}
