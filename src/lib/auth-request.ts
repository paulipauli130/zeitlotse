type AuthError = { code?: string; message?: string };

/** Better Auth answers in English. Messages of our own policy are German already and pass through. */
const texts: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-Mail-Adresse oder Passwort ist falsch.",
  EMAIL_NOT_VERIFIED: "Bitte bestätige zuerst deine E-Mail-Adresse. Wir haben dir einen neuen Link geschickt.",
  INVALID_PASSWORD: "Das aktuelle Passwort ist falsch.",
  INVALID_EMAIL: "Die E-Mail-Adresse ist ungültig.",
  INVALID_CODE: "Der Code ist falsch oder abgelaufen.",
  INVALID_BACKUP_CODE: "Der Recovery-Code ist falsch oder wurde schon verwendet.",
  OTP_HAS_EXPIRED: "Der Code ist abgelaufen. Fordere einen neuen an.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Zu viele falsche Eingaben. Fordere einen neuen Code an.",
  ACCOUNT_TEMPORARILY_LOCKED: "Zu viele falsche Codes. Versuche es später erneut.",
  INVALID_TWO_FACTOR_COOKIE: "Die Anmeldung hat zu lange gedauert. Bitte melde dich neu an.",
  INVALID_TOKEN: "Der Link ist ungültig oder abgelaufen. Fordere einen neuen an.",
  PASSWORD_TOO_SHORT: "Das Passwort muss mindestens 12 Zeichen lang sein.",
  PASSWORD_TOO_LONG: "Das Passwort darf höchstens 128 Zeichen lang sein.",
  SESSION_EXPIRED: "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.",
  SESSION_NOT_FRESH: "Deine Anmeldung liegt zu lange zurück. Melde dich ab und wieder an, dann klappt es.",
  AUTH_CANCELLED: "Die Anmeldung mit Passkey wurde abgebrochen.",
  ERROR_CEREMONY_ABORTED: "Der Vorgang wurde abgebrochen.",
  ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED: "Auf diesem Gerät ist bereits ein Passkey für dieses Konto eingerichtet.",
  PASSKEY_NOT_FOUND: "Dieser Passkey ist hier nicht bekannt.",
};

export function authErrorText(error: AuthError, fallback: string): string {
  if (error.code && texts[error.code]) return texts[error.code];
  if (error.message?.startsWith("Too many requests")) return "Zu viele Versuche. Bitte warte einen Moment.";
  return error.message || fallback;
}

/** Runs a call of the auth client. It never throws, so a lost connection cannot leave a form locked. */
export async function authRequest<T>(call: () => Promise<{ data: T | null; error: AuthError | null }>, fallback: string): Promise<{ data: T | null; error: string | null }> {
  try {
    const { data, error } = await call();
    return { data, error: error ? authErrorText(error, fallback) : null };
  } catch {
    return { data: null, error: "Keine Verbindung zum Server. Bitte versuche es erneut." };
  }
}
