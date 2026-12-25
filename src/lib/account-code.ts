/** Short code that identifies an account in the administration without revealing who it belongs to. */
export function accountCode(userId: string): string {
  const digits = userId.replaceAll("-", "").slice(0, 8).toUpperCase();
  return digits.slice(0, 4) + "-" + digits.slice(4);
}
