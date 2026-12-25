/**
 * Earlier versions stored these values through the admin UI, where they silently overrode .env.
 * They now belong to .env. A stored value stays active until its .env entry is changed for the
 * first time, so an update never changes the login address of a running installation.
 */
const KEYS = {
  BETTER_AUTH_URL: "better_auth_url",
  WEBAUTHN_RP_ID: "webauthn_rp_id",
  TRUSTED_ORIGINS: "trusted_origins",
};

export function resolveStartSettings(env, stored) {
  const result = { environment: {}, store: {}, remove: [], warnings: [] };
  for (const [name, key] of Object.entries(KEYS)) {
    const legacy = stored.get(key);
    if (legacy === undefined) continue;
    const configured = env[name] ?? "";
    const seenKey = "env_seen_" + key;
    const seen = stored.get(seenKey);
    if (legacy === configured || (seen !== undefined && seen !== configured)) {
      result.remove.push(key, seenKey);
      continue;
    }
    result.environment[name] = legacy;
    if (seen === undefined) result.store[seenKey] = configured;
    result.warnings.push(`${name} stammt noch aus der alten Administration (${legacy}). Trage den Wert in die .env ein; ab der nächsten Änderung dort gilt nur noch die .env.`);
  }
  return result;
}
