"use client";

import { createContext, useContext, useMemo, useRef } from "react";
import { Field, Hint } from "@/app/settings/ui";
import { apiFetch, downloadFile } from "@/lib/api-client";

/** Set for people whose employer manages the account. */
export type ManagedBy = { name: string; contact: string; since: string };

type Account = {
  api: typeof apiFetch;
  download: typeof downloadFile;
  managedBy: ManagedBy | null;
  /** True while an administrator looks at the account of an employee. */
  employer: boolean;
};

const AccountContext = createContext<Account>({ api: apiFetch, download: downloadFile, managedBy: null, employer: false });

/** Whose data the page shows. Components that also serve the employer view load and save through `api`. */
export const useAccount = () => useContext(AccountContext);

export function OwnAccount({ managedBy, children }: { managedBy: ManagedBy | null; children: React.ReactNode }) {
  const value = useMemo(() => ({ api: apiFetch, download: downloadFile, managedBy, employer: false }), [managedBy]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

const API = "/api/v1/";

/** Sends everything below to the routes for assigned accounts. Password and reason are entered once for the open page. */
export function EmployeeAccount({ id, children }: { id: string; children: React.ReactNode }) {
  // Refs, because every change of `api` would load all data again, and each time is an entry in the person's log.
  const password = useRef<HTMLInputElement>(null);
  const reason = useRef<HTMLInputElement>(null);
  const value = useMemo<Account>(() => {
    const target = (path: string) => API + "employer/" + id + "/" + path.slice(API.length);
    return {
      managedBy: null, employer: true,
      download: (path, name) => downloadFile(target(path), name),
      api: async (path, options = {}) => {
        if (!options.method || options.method === "GET") return apiFetch(target(path), options);
        const currentPassword = password.current?.value;
        if (!currentPassword) { password.current?.focus(); throw new Error("Bitte gib oben zuerst dein Passwort ein."); }
        const changeReason = reason.current?.value.trim();
        return apiFetch(target(path), { ...options, body: { ...options.body as object, currentPassword, ...(changeReason ? { changeReason } : {}) } });
      },
    };
  }, [id]);
  return (
    <AccountContext.Provider value={value}>
      <div className="zeit-settings-page mx-auto max-w-4xl" style={{ paddingBottom: 0 }}><section className="rounded-2xl border border-[var(--line)] bg-white p-5" aria-label="Für Änderungen">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field ref={password} label="Dein Passwort für Änderungen" type="password" autoComplete="current-password" />
          <Field ref={reason} label="Grund (Pflicht beim Löschen von Zeiten)" maxLength={500} autoComplete="off" />
        </div>
        <Hint>Die Person sieht jeden Aufruf, jede Änderung und den Grund in ihrem Protokoll, mit deinem Namen.</Hint>
      </section></div>
      {children}
    </AccountContext.Provider>
  );
}
