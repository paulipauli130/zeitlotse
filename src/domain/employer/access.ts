export type OperationMode = "single" | "employer";

type Account = {
  role: "admin" | "user";
  /** First day the employer may see and change; null while the account is private. */
  employerFrom: string | null;
};

/** Employees change nothing themselves. Private accounts and administrators keep managing their own. */
export const isManagedAccount = (mode: OperationMode, { role, employerFrom }: Account) => mode === "employer" && role !== "admin" && employerFrom !== null;

export type EmployerRequest = {
  mode: OperationMode;
  requester: { role: "admin" | "user"; locked: boolean; /** The password alone does not sign in. */ secured: boolean };
  /** Null when no such account exists. */
  target: { employerFrom: string | null; informed: boolean } | null;
  /** First day the request touches; null when it concerns no day, e.g. the personnel number. */
  firstDay: string | null;
};
export type Refusal = "mode" | "role" | "security" | "target" | "day";

/** The one decision whether an administrator may see or change an account. Null: allowed. */
export function refuseEmployerAccess({ mode, requester, target, firstDay }: EmployerRequest): Refusal | null {
  if (mode !== "employer") return "mode";
  if (requester.role !== "admin" || requester.locked) return "role";
  if (!requester.secured) return "security";
  // Private, uninformed and unknown accounts are told apart nowhere.
  if (!target?.employerFrom || !target.informed) return "target";
  return firstDay !== null && firstDay < target.employerFrom ? "day" : null;
}

/** Typed by the administrator to confirm a change of the mode. */
export const MODE_WORDS: Record<OperationMode, string> = { employer: "ARBEITGEBER", single: "EINZELNUTZUNG" };
