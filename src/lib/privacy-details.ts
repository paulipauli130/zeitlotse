/** What the operator of this installation adds to the privacy page. All values are plain text. */
export const privacyFields = [
  { key: "name", label: "Name oder Firma", required: true, max: 200 },
  { key: "address", label: "Anschrift", required: true, max: 500, lines: true },
  { key: "email", label: "E-Mail-Adresse", required: true, max: 255 },
  { key: "phone", label: "Telefon", max: 100 },
  { key: "officer", label: "Datenschutzbeauftragte Person", max: 500, lines: true, hint: "Name und Kontakt, falls vorhanden oder vorgeschrieben" },
  { key: "authority", label: "Zuständige Aufsichtsbehörde", max: 500, lines: true, hint: "Die Datenschutzbehörde deines Bundeslands" },
  { key: "legalBasis", label: "Rechtsgrundlage der Verarbeitung", required: true, max: 2000, lines: true, hint: "Zum Beispiel ein Verweis auf den passenden Teil von Art. 6 DSGVO" },
  { key: "retention", label: "Speicherdauer und Löschung", required: true, max: 2000, lines: true, hint: "Wie lange Daten und Backups aufbewahrt werden" },
  { key: "providers", label: "Eingesetzte Dienstleister", required: true, max: 2000, lines: true, hint: "Zum Beispiel Hosting und E-Mail-Versand, mit Land. Sonst „Keine“." },
  { key: "recipients", label: "Interne Empfänger beim Arbeitgeber", max: 2000, lines: true, hint: "Nur im Arbeitgebermodus sichtbar. Zum Beispiel Personalabteilung und Lohnabrechnung" },
  { key: "security", label: "Zusätzliche Schutzmaßnahmen", max: 2000, lines: true, hint: "Zum Beispiel ein verschlüsselter Server-Datenträger. Nur eintragen, was wirklich eingerichtet ist." },
] as const satisfies ReadonlyArray<{ key: string; label: string; max: number; required?: boolean; lines?: boolean; hint?: string }>;

export type PrivacyDetails = Record<(typeof privacyFields)[number]["key"], string>;

export const emptyPrivacyDetails = Object.fromEntries(privacyFields.map(({ key }) => [key, ""])) as PrivacyDetails;

/** Labels of the entries the page cannot do without. */
export const missingPrivacyDetails = (details: PrivacyDetails): string[] =>
  privacyFields.filter((field) => "required" in field && !details[field.key]).map((field) => field.label);
