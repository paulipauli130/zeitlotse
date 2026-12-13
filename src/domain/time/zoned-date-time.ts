/**
 * Convert a wall-clock datetime-local value in an explicit IANA timezone
 * into an absolute UTC ISO timestamp. This avoids interpreting the value in
 * the browser's own timezone when the account uses a different timezone.
 */
export function zonedDateTimeToIso(value: string, timeZone: string): string {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})$/.exec(value);
  if (!match) throw new RangeError("Datum und Uhrzeit müssen im Format YYYY-MM-DDTHH:mm angegeben werden.");

  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    throw new RangeError("Ungültiges Datum oder ungültige Uhrzeit.");
  }

  const targetWallClock = new Date(0);
  targetWallClock.setUTCFullYear(year, month - 1, day);
  targetWallClock.setUTCHours(hour, minute, 0, 0);
  const targetMilliseconds = targetWallClock.getTime();
  if (
    targetWallClock.getUTCFullYear() !== year ||
    targetWallClock.getUTCMonth() !== month - 1 ||
    targetWallClock.getUTCDate() !== day
  ) {
    throw new RangeError("Ungültiges Kalenderdatum.");
  }

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    throw new RangeError("Ungültige IANA-Zeitzone.");
  }

  // Fixed-point offset correction. Ambiguous fall-back times deterministically
  // select the earlier occurrence; nonexistent spring-forward times fail closed.
  let candidate = targetMilliseconds;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const parts = formatter.formatToParts(new Date(candidate));
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedWallClock = new Date(0);
    representedWallClock.setUTCFullYear(
      Number(values.year),
      Number(values.month) - 1,
      Number(values.day),
    );
    representedWallClock.setUTCHours(
      Number(values.hour),
      Number(values.minute),
      Number(values.second),
      0,
    );
    const difference = targetMilliseconds - representedWallClock.getTime();
    if (difference === 0) return new Date(candidate).toISOString();
    candidate += difference;
  }

  throw new RangeError("Diese lokale Uhrzeit existiert wegen einer Zeitumstellung nicht in der gewählten Zeitzone.");
}
