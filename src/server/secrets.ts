import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function key(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET ist nicht ausreichend konfiguriert.");
  return createHash("sha256").update(secret).digest();
}

/** Encrypts a stored value (AES-256-GCM) with a key derived from AUTH_SECRET. */
export function encryptSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["enc", "v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(":");
}

export function decryptSecret(value: string): string {
  const [prefix, version, iv, tag, encrypted] = value.split(":");
  if (prefix !== "enc" || version !== "v1" || !iv || !tag || !encrypted) throw new Error("Der gespeicherte Wert hat ein ungültiges Verschlüsselungsformat.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64")), decipher.final()]).toString("utf8");
}
