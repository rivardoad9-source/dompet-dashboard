import { describe, expect, it } from "vitest";
import { banknotes, contrast, cumulative, curve, horizonData, onCurve, ridge, ridgeTone, skyTime, spendPerDay, type Pt } from "./horizon";
import type { Transaction } from "./types";

const t = (amount: number, date: string, type: "in" | "out" = "out"): Transaction => ({ id: date + amount, type, amount, note: "x", date, categoryId: "makanan", createdAt: 0 });

it("belanja per hari dan total berjalan", () => {
  const d = spendPerDay([t(5, "2026-02-01"), t(7, "2026-02-01"), t(9, "2026-02-28"), t(99, "2026-02-02", "in"), t(1, "2026-03-01")], "2026-02");
  expect(d).toHaveLength(28);
  expect([d[0], d[1], d[27]]).toEqual([12, 0, 9]);
  expect(cumulative([1, 2, 3])).toEqual([0, 1, 3, 6]);
});

describe("kurva", () => {
  const p: Pt[] = [[0, 100], [10, 100], [20, 40], [30, 40], [40, 10]];
  it("melewati semua titik dan tidak pernah berbalik arah", () => {
    p.forEach(([, y], i) => expect(onCurve(p, i)).toBeCloseTo(y, 6));
    let last = 100;
    for (let a = 0; a <= 4; a += 0.05) {
      const y = onCurve(p, a);
      expect(y).toBeLessThanOrEqual(last + 1e-6);
      last = y;
    }
  });
  it("aman untuk satu titik (tanggal 1 atau akun kosong)", () => {
    expect(curve([[0, 5]])).toBe("M0.0 5.0");
    expect(onCurve([[0, 5]], 0)).toBe(5);
    expect(curve([[0, 5], [9, 5]])).not.toContain("NaN");
  });
});

it("data Beranda di tanggal 1, tanggal 31, dan tanpa catatan tidak menghasilkan NaN", () => {
  const bills = { tracked: [], dismissed: [], manual: [] };
  for (const d of ["2026-12-01", "2026-12-31"]) {
    for (const tx of [[], [t(50_000, "2026-12-01"), t(9, "2026-11-30")]]) {
      const h = horizonData({ transactions: tx, bills }, new Date(`${d}T10:00:00`));
      expect(h.now).toHaveLength(h.today + 1);
      expect(Number.isFinite(h.end) && Number.isFinite(h.max) && h.max > 0).toBe(true);
    }
  }
});

it("lembar uang berjumlah sama dengan nominalnya", () => {
  const sum = (n: number) => banknotes(n).reduce((s, x) => s + x.value * x.count, 0);
  expect(sum(140_000)).toBe(140_000);
  expect(sum(13_000)).toBe(13_000);
  expect(sum(1_405_000)).toBe(1_405_000);
  expect(banknotes(900)).toEqual([]);
  expect(banknotes(140_000)).toHaveLength(3);
});

it("bukit 0 sampai 1, termasuk bulan tanpa belanja", () => {
  for (const d of [Array(30).fill(0), Array.from({ length: 31 }, (_, i) => i * 1000)]) {
    for (const v of ridge(d)) expect(v >= 0 && v <= 1).toBe(true);
  }
  // Teks di setiap bukit terbaca, berapa pun jumlah bulannya.
  for (let n = 2; n <= 12; n++) {
    for (let i = 0; i < n; i++) {
      const { fill, ink } = ridgeTone(i / (n - 1));
      expect(contrast(fill, ink === "#fff" ? [255, 255, 255] : [7, 20, 33])).toBeGreaterThan(4.5);
    }
  }
});

it("langit mengikuti jam", () => {
  expect([3, 7, 12, 17, 22].map(skyTime)).toEqual(["night", "dawn", "day", "dusk", "night"]);
});
