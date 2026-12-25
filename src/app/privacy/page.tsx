import Link from "next/link";

export const metadata = { title: "Datenschutzhinweise – Zeitlotse" };

export default function PrivacyPage() {
  return <main className="mx-auto min-h-screen max-w-3xl px-5 py-10">
    <Link href="/register" className="text-sm font-semibold text-[var(--brand)] underline">← Zur Registrierung</Link>
    <p className="mt-8 text-sm font-semibold text-[var(--brand)]">ZEITLOTSE</p>
    <h1 className="mt-2 text-3xl font-bold">Datenschutzhinweise</h1>
    <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">Hinweis: Diese Informationen beschreiben die technische Verarbeitung in Zeitlotse. Vor einem öffentlichen oder geschäftlichen Einsatz müssen Betreibername, Kontaktdaten, Rechtsgrundlagen, Aufbewahrungsfristen, Auftragsverarbeiter und Betroffenenrechte durch den Betreiber ergänzt und rechtlich geprüft werden. Diese Seite ist keine vollständige DSGVO-Rechtsberatung und ersetzt keine individuelle Datenschutzerklärung.</p>
    <section className="mt-8 space-y-4 text-sm leading-7">
      <h2 className="text-xl font-bold">1. Verantwortlicher und Kontakt</h2>
      <p>Verantwortlich ist der Betreiber des jeweiligen Zeitlotse-Servers. Name, ladungsfähige Anschrift und Kontaktmöglichkeit müssen vom Betreiber vor Freischaltung ergänzt werden.</p>
      <h2 className="text-xl font-bold">2. Verarbeitete Daten</h2>
      <p>Bei der Kontoerstellung werden Name, E-Mail-Adresse und ein Passwort-Hash verarbeitet. Bei der Nutzung entstehen Arbeitszeit- und Pausenbuchungen, Arbeitszeitmodelle, Abwesenheiten, Berufsschultage, Bereitschaften, Gleitzeitbuchungen und technische Sicherheitsprotokolle. Freiwillig können Arbeitgeber, Personalnummer und Zeitausweisnummer für den Arbeitszeitnachweis gespeichert werden, ebenso verschlüsselt abgelegte Links zu iCal-Kalendern. Sitzungs- und Authentifizierungsdaten werden zur Anmeldung und Absicherung verarbeitet.</p>
      <h2 className="text-xl font-bold">3. Zweck und Zugriffstrennung</h2>
      <p>Die Daten dienen ausschließlich der persönlichen Arbeitszeitverwaltung und dem sicheren Betrieb. Datensätze werden einem Benutzerkonto zugeordnet. Anwendungsabfragen müssen serverseitig auf die ID der angemeldeten Sitzung beschränkt sein. Andere Benutzer erhalten über die Anwendung keinen Zugriff auf diese Daten. Administratoren sehen in der Nutzerverwaltung nur Kontokennung, Rolle, Monat der Anlage und Sicherheitsstatus.</p>
      <h2 className="text-xl font-bold">4. Speicherung und Sicherheit</h2>
      <p>Die Anwendung verwendet PostgreSQL auf dem Server, Passwort-Hashing mit Argon2id, geschützte Sitzungs-Cookies, Mehrfaktor-Authentifizierung und HTTPS im produktiven Betrieb. Datenbankzugriffe sind auf das interne Docker-Netz beschränkt. Für echte Verschlüsselung ruhender Daten muss der Betreiber zusätzlich den Datenträger bzw. das Dateisystem des Servers mit LUKS/dm-crypt verschlüsseln und Backups separat verschlüsselt aufbewahren. Dateirechte allein sind keine Verschlüsselung. Der Verschlüsselungsschlüssel darf nicht auf demselben ungeschützten Datenträger liegen.</p>
      <h2 className="text-xl font-bold">5. Empfänger und Drittlandübermittlung</h2>
      <p>Je nach Serverkonfiguration können der Hostinganbieter, E-Mail-Versanddienstleister und technische Infrastruktur-Anbieter Zugriff auf erforderliche Verbindungs- oder Betriebsdaten haben. Beim Eintragen gesetzlicher Feiertage ruft der Server das gewählte Jahr beim Feiertagsdienst Nager.Date (nagerholidays.com) ab; Konto-, Zeit- und Bundeslanddaten werden dabei nicht übermittelt. Ruft ein Benutzer einen gespeicherten iCal-Link ab, verbindet sich der Server mit dem Anbieter dieses Kalenders. Schaltet ein Benutzer Push-Nachrichten ein, übergibt der Server verschlüsselte Hinweise ohne Zeitdaten an den Push-Dienst des Browserherstellers (zum Beispiel Apple, Google, Mozilla oder Microsoft, auch außerhalb der EU); gespeichert wird dafür die Geräteadresse bei diesem Dienst. Die Updateprüfung durch Administratoren fragt GitHub ab, ohne Daten der Installation zu übermitteln. Der Betreiber muss die tatsächlich eingesetzten Anbieter und etwaige Drittlandübermittlungen ergänzen und bewerten.</p>
      <h2 className="text-xl font-bold">6. Speicherdauer und Löschung</h2>
      <p>Der Betreiber muss verbindliche Aufbewahrungs- und Löschfristen festlegen. Arbeitszeit- und Buchungsdaten sollten nicht länger als für den festgelegten Zweck und gesetzliche Pflichten erforderlich gespeichert werden. Backups unterliegen einem eigenen Löschzyklus.</p>
      <h2 className="text-xl font-bold">7. Rechte betroffener Personen</h2>
      <p>Betroffene können im gesetzlichen Rahmen Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch verlangen sowie sich bei einer Datenschutzaufsichtsbehörde beschweren. Ein Datenexport steht in den Einstellungen bereit. Ein Konto löscht der Betreiber auf Anfrage nach der Betriebsanleitung.</p>
      <h2 className="text-xl font-bold">8. Kontakt zum Datenschutz</h2>
      <p>Die Kontaktadresse des Betreibers und gegebenenfalls des Datenschutzbeauftragten muss hier ergänzt werden.</p>
    </section>
  </main>;
}
