import { useState } from "react";
import { useAccount } from "@/components/account";
import { accountCode } from "@/lib/account-code";
import type { Profile, SectionProps } from "../types";
import { Field, Hint, primaryButton, Section } from "../ui";

export function ProfileSection({ profile, timezone, busy, run }: SectionProps & { profile: Profile | null }) {
  const { api, managedBy } = useAccount();
  const [value, setValue] = useState(timezone);
  return (
    <Section title="Profil und Zeitzone">
      <Hint>{profile ? profile.name + " · " + profile.email : "Wird geladen …"}</Hint>
      {profile && <p className="mt-2 text-sm text-[var(--muted)]">Kontokennung: <strong className="select-all tabular-nums">{accountCode(profile.id)}</strong>. {managedBy ? "Name, E-Mail-Adresse und Zeitzone (" + timezone + ") ändert dein Arbeitgeber." : "Nenne sie dem Betreiber, wenn er dir bei deinem Konto helfen soll. Er sieht weder deinen Namen noch deine Zeiten."}</p>}
      {!managedBy && <>
      <div className="mt-4 grid"><Field label="IANA-Zeitzone" value={value} onChange={(event) => setValue(event.target.value)} /></div>
      <button
        disabled={busy || !value.trim() || value.trim() === timezone}
        onClick={() => void run(async () => {
          await api("/api/v1/profile", { method: "PATCH", body: { timezone: value.trim() } });
          // Every date on this page depends on the time zone.
          window.location.reload();
        })}
        className={"mt-3 " + primaryButton}
      >Zeitzone speichern</button>
      </>}
    </Section>
  );
}
