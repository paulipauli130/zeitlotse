import Link from "next/link";
import { missingPrivacyDetails } from "@/lib/privacy-details";
import { getAdminSettings } from "@/server/admin-settings";

export const metadata = { title: "Datenschutzhinweise – Zeitlotse" };

// The operator can change the details at any time.
export const dynamic = "force-dynamic";

const Entry = ({ children }: { children: string }) => <p className="whitespace-pre-line break-words">{children}</p>;

export default async function PrivacyPage() {
  const { privacy } = await getAdminSettings();
  const missing = missingPrivacyDetails(privacy);
  return <main className="mx-auto min-h-screen max-w-3xl px-5 py-10">
    <Link href="/" className="text-sm font-semibold text-[var(--brand)] underline">← Zu Zeitlotse</Link>
    <p className="mt-8 text-sm font-semibold text-[var(--brand)]">ZEITLOTSE</p>
    <h1 className="mt-2 text-3xl font-bold">Datenschutzhinweise</h1>
    {missing.length > 0 && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">Diese Hinweise sind noch nicht vollständig. Der Betreiber muss in der Administration ergänzen: {missing.join(", ")}.</p>}
    <section className="mt-8 space-y-4 text-sm leading-7">
      <h2 className="text-xl font-bold">1. Verantwortlicher und Kontakt</h2>
      <p>Verantwortlich ist der Betreiber dieses Zeitlotse-Servers{privacy.name || privacy.address ? ":" : "."}</p>
      {(privacy.name || privacy.address) && <Entry>{[privacy.name, privacy.address].filter(Boolean).join("\n")}</Entry>}
      {privacy.email && <p>E-Mail: <a href={"mailto:" + privacy.email} className="text-[var(--brand)] underline">{privacy.email}</a></p>}
      {privacy.phone && <p>Telefon: {privacy.phone}</p>}
      {privacy.officer && <><h3 className="font-bold">Datenschutzbeauftragte Person</h3><Entry>{privacy.officer}</Entry></>}
      <h2 className="text-xl font-bold">2. Verarbeitete Daten</h2>
      <p>Bei der Kontoerstellung werden Name, E-Mail-Adresse und ein Passwort-Hash verarbeitet. Bei der Nutzung entstehen Arbeitszeit- und Pausenbuchungen, Arbeitszeitmodelle, Abwesenheiten, Berufsschultage, Bereitschaften, Gleitzeitbuchungen und technische Sicherheitsprotokolle. Freiwillig können Arbeitgeber, Personalnummer und Zeitausweisnummer für den Arbeitszeitnachweis gespeichert werden, ebenso verschlüsselt abgelegte Links zu iCal-Kalendern. Sitzungs- und Authentifizierungsdaten werden zur Anmeldung und Absicherung verarbeitet.</p>
      <h2 className="text-xl font-bold">3. Zweck und Zugriffstrennung</h2>
      <p>Die Daten dienen ausschließlich der persönlichen Arbeitszeitverwaltung und dem sicheren Betrieb. Datensätze werden einem Benutzerkonto zugeordnet. Anwendungsabfragen müssen serverseitig auf die ID der angemeldeten Sitzung beschränkt sein. Andere Benutzer erhalten über die Anwendung keinen Zugriff auf diese Daten. Administratoren sehen in der Nutzerverwaltung nur Kontokennung, Rolle, Monat der Anlage und Sicherheitsstatus.</p>
      {privacy.legalBasis && <><h3 className="font-bold">Rechtsgrundlage</h3><Entry>{privacy.legalBasis}</Entry></>}
      <h2 id="security" className="text-xl font-bold">4. Privatsphäre und Verschlüsselung</h2>
      <h3 className="font-bold">Deine Privatsphäre</h3>
      <ul className="list-disc space-y-1 pl-5">
        <li>Zeitlotse enthält keine Werbung, kein Tracking und keine Analysedienste. Cookies dienen nur der Anmeldung.</li>
        <li>Andere Nutzer sehen deine Zeiten nicht. Auch die Nutzerverwaltung zeigt weder Namen noch E-Mail-Adressen oder Zeitdaten.</li>
        <li>Benachrichtigungen per E-Mail und Push enthalten keine Zeiten, Tage oder Salden.</li>
      </ul>
      <h3 className="font-bold">So sind die Daten geschützt</h3>
      <ul className="list-disc space-y-1 pl-5">
        <li><strong>Übertragung:</strong> Im produktiven Betrieb läuft die Verbindung verschlüsselt über HTTPS. Du erkennst es daran, dass die Adresse mit „https://“ beginnt.</li>
        <li><strong>Passwort:</strong> Gespeichert wird nur ein Hash (Argon2id). Dein Passwort lässt sich daraus nicht auslesen.</li>
        <li><strong>Zugangsdaten:</strong> Schlüssel der Authenticator-App, Einmal- und Recovery-Codes sowie Links zu iCal-Kalendern liegen verschlüsselt in der Datenbank.</li>
        <li><strong>Backups:</strong> Die Backup-Funktion von Zeitlotse verschlüsselt Datenbank-Backups mit AES-256.</li>
      </ul>
      <h3 className="font-bold">Was du wissen solltest</h3>
      <p>Arbeitszeiten, Abwesenheiten, Name und E-Mail-Adresse sind nicht Ende-zu-Ende-verschlüsselt. Wer den Server betreibt und Zugriff auf die Datenbank hat, kann sie technisch lesen. Ob zusätzlich der Datenträger des Servers verschlüsselt ist, hängt vom Betreiber ab.</p>
      {privacy.security && <><h3 className="font-bold">Zusätzliche Schutzmaßnahmen des Betreibers</h3><Entry>{privacy.security}</Entry></>}
      <h3 className="font-bold">Das kannst du selbst tun</h3>
      <ul className="list-disc space-y-1 pl-5">
        <li>Nutze ein eigenes, langes Passwort und schütze dein Konto mit einem Passkey oder zweitem Faktor.</li>
        <li>Sperre dein Gerät. Buchungen ohne Netz liegen bis zur Übertragung unverschlüsselt im Browser.</li>
        <li>Melde dich auf fremden Geräten wieder ab und bewahre exportierte Dateien sicher auf. PDF, CSV und Datenexport sind nicht verschlüsselt.</li>
      </ul>
      <h2 className="text-xl font-bold">5. Empfänger und Drittlandübermittlung</h2>
      <p>Je nach Serverkonfiguration können der Hostinganbieter, E-Mail-Versanddienstleister und technische Infrastruktur-Anbieter Zugriff auf erforderliche Verbindungs- oder Betriebsdaten haben. Beim Eintragen gesetzlicher Feiertage ruft der Server das gewählte Jahr beim Feiertagsdienst Nager.Date (nagerholidays.com) ab; Konto-, Zeit- und Bundeslanddaten werden dabei nicht übermittelt. Ruft ein Benutzer einen gespeicherten iCal-Link ab, verbindet sich der Server mit dem Anbieter dieses Kalenders. Schaltet ein Benutzer Push-Nachrichten ein, übergibt der Server verschlüsselte Hinweise ohne Zeitdaten an den Push-Dienst des Browserherstellers (zum Beispiel Apple, Google, Mozilla oder Microsoft, auch außerhalb der EU); gespeichert wird dafür die Geräteadresse bei diesem Dienst. Die Updateprüfung durch Administratoren fragt GitHub ab, ohne Daten der Installation zu übermitteln.</p>
      {privacy.providers && <><h3 className="font-bold">Eingesetzte Dienstleister</h3><Entry>{privacy.providers}</Entry></>}
      <h2 className="text-xl font-bold">6. Speicherdauer und Löschung</h2>
      {privacy.retention && <Entry>{privacy.retention}</Entry>}
      <p>Arbeitszeit- und Buchungsdaten sollten nicht länger als für den festgelegten Zweck und gesetzliche Pflichten erforderlich gespeichert werden. Backups unterliegen einem eigenen Löschzyklus.</p>
      <h2 className="text-xl font-bold">7. Rechte betroffener Personen</h2>
      <p>Betroffene können im gesetzlichen Rahmen Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch verlangen sowie sich bei einer Datenschutzaufsichtsbehörde beschweren. Ein Datenexport steht in den Einstellungen bereit. Ein Konto löscht der Betreiber auf Anfrage nach der Betriebsanleitung. Wende dich dafür an den oben genannten Kontakt.</p>
      {privacy.authority && <><h3 className="font-bold">Zuständige Aufsichtsbehörde</h3><Entry>{privacy.authority}</Entry></>}
    </section>
  </main>;
}
