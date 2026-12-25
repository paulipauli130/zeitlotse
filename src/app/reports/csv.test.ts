import { expect, it } from "vitest";
import { buildCsv } from "./csv";
import type { Summary } from "./types";

it("exports the corrected balance so that the column adds up", () => {
  const data: Summary = {
    from: "2026-12-01", to: "2026-12-02", today: "2026-12-02", lifetimeBalanceMinutes: 45, hints: [],
    totals: { targetMinutes: 960, actualMinutes: 1080, balanceMinutes: 30 },
    days: [
      { local_date: "2026-12-01", status: "closed", targetMinutes: 480, scheduledMinutes: 480, actualMinutes: 600, balanceMinutes: 120, ledgerMinutes: 30, note: "=Homeoffice" },
      { local_date: "2026-12-02", status: "open", targetMinutes: null, scheduledMinutes: null, actualMinutes: 480, balanceMinutes: null, ledgerMinutes: 0, note: null },
    ],
  };
  const csv = buildCsv(data);
  expect(csv).toContain('"2026-12-01";"10:00";"8:00";"0:30";"30";"Abgeschlossen";"\'=Homeoffice"');
  expect(csv).toContain('"2026-12-02";"8:00";"";"0:00";"0";"Offen";""');
  expect(csv).toContain('"Summe";"18:00";"16:00";"0:30";"30";"";""');
  data.days[0].ledgerMinutes = -90;
  const decimal = buildCsv(data, "decimal");
  expect(decimal).toContain('"Ist (Dezimalstunden)"');
  expect(decimal).toContain('"2026-12-01";"10,00";"8,00";"-1,50";"-90";"Abgeschlossen"');
});
