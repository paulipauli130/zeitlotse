"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { authRequest } from "@/lib/auth-request";
import { readShortcut, withShortcut } from "@/lib/shortcut";
import { BrandLogo } from "@/components/brand";

type TwoFactorMethod = "totp" | "otp";

export function LoginForm({ registration }: { registration: boolean }) {
  const router = useRouter();
  // An app shortcut opened without a session goes on after signing in.
  const home = withShortcut("/", readShortcut(useSearchParams().get("stempeln")));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [method, setMethod] = useState<TwoFactorMethod>("totp");
  const [challenge, setChallenge] = useState(false);
  const [methods, setMethods] = useState<TwoFactorMethod[]>(["totp", "otp"]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [codeSent, setCodeSent] = useState(false);

  async function sendCode() {
    setBusy(true); setMessage(""); setCodeSent(false);
    const result = await authRequest(() => authClient.twoFactor.sendOtp({ trustDevice: false }), "Der E-Mail-Code konnte nicht gesendet werden.");
    setBusy(false);
    if (result.error) setMessage(result.error);
    else setCodeSent(true);
  }

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const result = await authRequest(() => authClient.signIn.email({ email, password }), "Anmeldung fehlgeschlagen.");
    setBusy(false);
    if (result.error) { setMessage(result.error); return; }
    const data = result.data as typeof result.data & { twoFactorRedirect?: boolean; twoFactorMethods?: TwoFactorMethod[] };
    if (data?.twoFactorRedirect) {
      const available = data.twoFactorMethods || ["totp", "otp"];
      setMethods(available);
      setMethod(available.includes("totp") ? "totp" : "otp");
      setChallenge(true);
      if (!available.includes("totp")) await sendCode();
      return;
    }
    router.replace(home); router.refresh();
  }

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    const result = await authRequest<unknown>(() => method === "totp"
      ? authClient.twoFactor.verifyTotp({ code, trustDevice: false })
      : authClient.twoFactor.verifyOtp({ code, trustDevice: false }), "Code ungültig oder abgelaufen.");
    setBusy(false);
    if (result.error) { setMessage(result.error); return; }
    router.replace(home); router.refresh();
  }

  async function useBackupCode() {
    setBusy(true);
    const result = await authRequest(() => authClient.twoFactor.verifyBackupCode({ code, trustDevice: false }), "Recovery-Code ungültig.");
    setBusy(false);
    if (result.error) setMessage(result.error);
    else { router.replace(home); router.refresh(); }
  }

  async function passkeySignIn() {
    setBusy(true);
    const result = await authRequest<unknown>(() => authClient.signIn.passkey({}), "Passkey-Anmeldung fehlgeschlagen.");
    setBusy(false);
    if (result.error) setMessage(result.error);
    else { router.replace(home); router.refresh(); }
  }

  return (
    <main className="zeit-login-page flex min-h-screen items-center justify-center px-4 py-10">
      <section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 sm:p-8">
        <div className="mb-7"><BrandLogo variant="full" /></div>
        <p className="zeit-login-kicker">Dein persönlicher Zeitüberblick</p>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight">{challenge ? "Zweiter Faktor" : "Willkommen zurück"}</h1>
        {!challenge ? <>
          <form onSubmit={signIn} className="mt-6 space-y-4">
            <label className="block text-sm font-medium">E-Mail-Adresse<input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3 outline-none transition focus:border-[var(--brand)] focus:ring-2 focus:ring-blue-100" /></label>
            <label className="block text-sm font-medium">Passwort<input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3 outline-none transition focus:border-[var(--brand)] focus:ring-2 focus:ring-blue-100" /></label>
            <button disabled={busy} className="w-full rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white transition hover:bg-[var(--action-hover)] disabled:opacity-50">{busy ? "Anmeldung …" : "Anmelden"}</button>
          </form>
          <div className="my-5 flex items-center gap-3 text-xs text-[var(--muted)]"><span className="h-px flex-1 bg-[var(--line)]"/><span>oder</span><span className="h-px flex-1 bg-[var(--line)]"/></div>
          <button onClick={passkeySignIn} disabled={busy} className="w-full rounded-xl border border-[var(--line)] px-4 py-3 font-semibold transition hover:bg-slate-50">Mit Passkey anmelden</button>
          <p className="mt-4 text-center text-xs"><a href="/reset-password" className="font-semibold text-[var(--brand-dark)] hover:underline">Passwort vergessen?</a></p>
          {registration && <>
          <p className="mt-6 border-t border-[var(--line)] pt-5 text-center text-sm">Noch kein Konto?</p>
          <a href="/register" className="mt-2 block w-full rounded-xl border-2 border-[var(--brand)] px-4 py-3 text-center font-semibold text-[var(--brand-dark)] transition hover:bg-[var(--accent-soft)]">Registrieren</a>
          </>}
          <p className="mt-2 text-center text-xs text-[var(--muted)]">Erste Servereinrichtung? <a href="/setup" className="font-semibold text-[var(--brand-dark)] hover:underline">Installationscode verwenden</a></p><p className="mt-2 text-center text-xs"><a href="/privacy" className="text-[var(--muted)] hover:underline">Datenschutzhinweise</a></p>
        </> : <form onSubmit={verify} className="mt-6 space-y-4">
          <p role="status" className="text-sm text-[var(--muted)]">{method === "otp" && codeSent ? "Wir haben dir einen Code per E-Mail geschickt. Er ist nur kurz gültig." : "Bestätige deine Anmeldung mit einem Einmalcode."}</p>
          <label className="block text-sm font-medium">Verfahren<select value={method} onChange={(e) => setMethod(e.target.value as TwoFactorMethod)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3">{methods.includes("totp") && <option value="totp">Authenticator-App</option>}{methods.includes("otp") && <option value="otp">E-Mail-Code</option>}</select></label>
          <label className="block text-sm font-medium">Code<input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 w-full rounded-xl border border-[var(--line)] px-3 py-3" /></label>
          <button disabled={busy} className="w-full rounded-xl bg-[var(--action)] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Prüfe Code …" : "Code bestätigen"}</button>
          <button type="button" onClick={useBackupCode} disabled={busy} className="w-full rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-medium">Stattdessen Recovery-Code verwenden</button>
          {method === "otp" && <button type="button" onClick={sendCode} disabled={busy} className="w-full text-sm text-[var(--brand-dark)] hover:underline disabled:opacity-50">E-Mail-Code erneut senden</button>}
        </form>}
        {message && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{message}</p>}
      </section>
    </main>
  );
}
