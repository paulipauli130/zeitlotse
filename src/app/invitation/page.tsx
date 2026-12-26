import { InvitationForm } from "./invitation-form";

export const metadata = { title: "Passwort festlegen – Zeitlotse", robots: { index: false }, referrer: "no-referrer" as const };

export default async function InvitationPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <InvitationForm token={typeof token === "string" ? token : ""} />;
}
