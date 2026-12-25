"use client";
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { authRequest } from "@/lib/auth-request";
import { apiFetch, errorText } from "@/lib/api-client";
import { AccountAccess } from "./account-access";

export function SecuritySettings({ email, timezone }: { email: string; timezone: string }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [qr, setQr] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [passkeys, setPasskeys] = useState<Array<{ id: string; name: string | null; createdAt?: string | Date | null }>>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const loadPasskeys = useCallback(async () => {
    const result = await authRequest(() => authClient.passkey.listUserPasskeys(), "Passkeys konnten nicht geladen werden.");
    if (result.data) setPasskeys(result.data.map((item) => ({ id: item.id, name: item.name ?? null, createdAt: item.createdAt })));
  }, []);
  useEffect(() => { void Promise.resolve().then(() => loadPasskeys()); }, [loadPasskeys]);

  async function enableTotp() {
    setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.twoFactor.enable({ password, method: "totp", issuer: "Zeitlotse" }), "TOTP konnte nicht eingerichtet werden.");
    setBusy(false);
    if (result.error) { setMessage(result.error); return; }
    if (result.data?.method === "totp") {
      setQr(await QRCode.toDataURL(result.data.totpURI));
      setBackupCodes(result.data.backupCodes);
    }
    setMessage("Scanne den QR-Code und gib danach einen aktuellen 6-stelligen Code ein, um die Einrichtung zu bestätigen.");
  }

  async function verifyTotp() {
    setBusy(true);
    const result = await authRequest(() => authClient.twoFactor.verifyTotp({ code, trustDevice: false }), "Code ungültig.");
    setBusy(false);
    setMessage(result.error ?? "Authenticator-Code erfolgreich bestätigt.");
  }

  async function enableEmailOtp() {
    setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.twoFactor.enable({ password, method: "otp" }), "E-Mail-MFA konnte nicht aktiviert werden.");
    setBusy(false);
    setMessage(result.error ?? "E-Mail-Einmalcodes wurden aktiviert. SMTP und eine verifizierte E-Mail-Adresse müssen vorhanden sein.");
  }

  async function addPasskey() {
    setBusy(true); setMessage("");
    try { await apiFetch("/api/v1/passkey-confirm", { method: "POST", body: { currentPassword: password } }); }
    catch (error) { setBusy(false); setMessage(errorText(error)); return; }
    const result = await authRequest<unknown>(() => authClient.passkey.addPasskey({ name: "Zeitlotse Passkey" }), "Passkey konnte nicht hinzugefügt werden.");
    setBusy(false);
    setMessage(result.error ?? "Passkey erfolgreich registriert.");
    if (!result.error) await loadPasskeys();
  }

  async function deletePasskey(id: string) {
    setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.passkey.deletePasskey({ id }), "Passkey konnte nicht entfernt werden.");
    setBusy(false);
    setMessage(result.error ?? "Passkey entfernt.");
    if (!result.error) await loadPasskeys();
  }

  async function disableMfa() {
    setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.twoFactor.disable({ password }), "MFA konnte nicht deaktiviert werden.");
    setBusy(false);
    setMessage(result.error ?? "Zwei-Faktor-Authentifizierung deaktiviert.");
  }

  return (
    <main className="zeit-settings-page mx-auto max-w-3xl">
      <h1 className="mt-2 text-3xl font-bold">Sicherheit & Anmeldung</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Angemeldet als {email}</p>
      <label className="mt-6 block text-sm font-medium">Aktuelles Passwort<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-white px-3 py-3"/></label>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Passkeys</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Anmeldung mit Face ID, Touch ID, Windows Hello oder einem FIDO2-Sicherheitsschlüssel. Gib zum Hinzufügen oben dein aktuelles Passwort ein.</p>
        <button onClick={addPasskey} disabled={busy || password.length < 12} className="mt-4 rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white disabled:opacity-50">Passkey hinzufügen</button>
        <ul className="mt-4 divide-y divide-[var(--line)]">{passkeys.map((item)=><li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{item.name || "Passkey"}{item.createdAt ? " · " + new Date(item.createdAt).toLocaleDateString("de-DE", { timeZone: timezone }) : ""}</span><button disabled={busy} onClick={()=>void deletePasskey(item.id)} className="text-red-700 underline">Entfernen</button></li>)}</ul>
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Authenticator-App (TOTP)</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Kompatibel mit Google Authenticator, Microsoft Authenticator und anderen TOTP-Apps.</p>
        <button onClick={enableTotp} disabled={busy || password.length < 12} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold disabled:opacity-50">Authenticator einrichten</button>
        {qr && <div className="mt-4"><Image src={qr} alt="QR-Code zur Einrichtung der Authenticator-App" width={208} height={208} unoptimized className="h-52 w-52 rounded-xl border p-2"/><p className="mt-2 text-xs text-[var(--muted)]">Den QR-Code vertraulich behandeln. Er enthält das TOTP-Geheimnis.</p><label className="mt-3 block text-sm font-medium">6-stelliger Code<input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3"/></label><button onClick={verifyTotp} disabled={busy || code.length !== 6} className="mt-3 rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white disabled:opacity-50">Authenticator bestätigen</button></div>}
      </section>
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">E-Mail-Einmalcodes</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Codes gehen an deine verifizierte Adresse. Sobald eine Authenticator-App eingerichtet ist, gilt nur noch deren Code; E-Mail-Codes werden dann nicht mehr angenommen.</p>
        <button onClick={enableEmailOtp} disabled={busy || password.length < 12} className="mt-4 rounded-xl border border-[var(--line)] px-4 py-3 font-semibold disabled:opacity-50">E-Mail-MFA aktivieren</button>
      </section>
      {backupCodes.length > 0 && <section className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="font-bold">Recovery-Codes – jetzt sicher speichern</h2><p className="mt-2 text-sm">Jeder Code kann nur einmal verwendet werden. Speichere sie offline.</p><ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">{backupCodes.map((item) => <li key={item}>{item}</li>)}</ul></section>}
      <section className="mt-4 rounded-2xl border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">MFA deaktivieren</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">Die Deaktivierung erfordert dein aktuelles Passwort.</p>
        <button onClick={disableMfa} disabled={busy || password.length < 12} className="mt-4 rounded-xl border border-red-200 px-4 py-3 font-semibold text-red-700 disabled:opacity-50">MFA deaktivieren</button>
      </section>
      <AccountAccess timezone={timezone} onMessage={setMessage} />
      {message && <p role="status" className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">{message}</p>}
    </main>
  );
}
