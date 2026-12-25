import { expect, it } from "vitest";
import { buildCsv } from "./csv";

it("exports the corrected balance so that the column adds up", () => {
  const csv = buildCsv({
    from: "2026-12-01", to: "2026-12-02", today: "2026-12-02", lifetimeBalanceMinutes: 45,
    totals: { targetMinutes: 960, actualMinutes: 1080, balanceMinutes: 30 },
    days: [
      { local_date: "2026-12-01", status: "closed", targetMinutes: 480, actualMinutes: 600, balanceMinutes: 120, ledgerMinutes: 30 },
      { local_date: "2026-12-02", status: "open", targetMinutes: null, actualMinutes: 480, balanceMinutes: null, ledgerMinutes: 0 },
    ],
  });
  expect(csv).toContain('"2026-12-01";"10:00";"8:00";"0:30";"30";"Abgeschlossen"');
  expect(csv).toContain('"2026-12-02";"8:00";"";"0:00";"0";"Offen"');
  expect(csv).toContain('"Summe";"18:00";"16:00";"0:30";"30";""');
});
