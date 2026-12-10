import { minutes, type Minutes } from "../time/duration";

export type AbsenceType = "vacation" | "sickness" | "public_holiday" | "school";
export type SchoolStatus = "scheduled" | "attended" | "cancelled";

export interface AbsenceCreditInput {
  type: AbsenceType;
  targetMinutes: Minutes;
  /** Optional explicit partial-day credit for non-school absences. */
  partialCreditMinutes?: Minutes;
  /** School cancellation means no school credit. Additional lessons do not change the default. */
  schoolStatus?: SchoolStatus;
  schoolCreditMinutes?: Minutes;
}

/** Returns the credit for one absence/day. Persistence must enforce one credit per user/day/type. */
export function calculateAbsenceCredit(input: AbsenceCreditInput): Minutes {
  if (input.type === "school") {
    if (input.schoolStatus === "cancelled") return minutes(0);
    return input.schoolCreditMinutes ?? minutes(480);
  }

  const credit = input.partialCreditMinutes ?? input.targetMinutes;
  if (credit > input.targetMinutes) {
    throw new RangeError("Eine Abwesenheitsgutschrift darf die tägliche Sollzeit nicht überschreiten.");
  }
  return credit;
}
