import { expect, it } from "vitest";
import { contrast } from "./horizon";
import { byName, ROCK, soilTone, strata } from "./strata";
import type { Transaction } from "./types";

const now = new Date("2026-12-22T10:00:00");
let n = 0;
const t = (amount: number, categoryId: string, date = "2026-12-10", note = "", type: "in" | "out" = "out"): Transaction => ({ id: `${n++}`, type, amount, categoryId, date, note, createdAt: n });
const bills = { tracked: ["kos"], dismissed: [], manual: [] };

it("semua pengeluaran bulan ini masuk tepat sekali, tagihan di dasar", () => {
  const list = [t(500, "makanan"), t(900, "tagihan", "2026-12-05", "Kos"), t(300, "belanja"), t(200, "hiburan"), t(100, "kesehatan"), t(50, "transport"), t(9999, "gaji", "2026-12-01", "", "in")];
  const layers = strata({ transactions: list, bills }, now);
  expect(layers.map((l) => l.id)).toEqual(["makanan", "belanja", "hiburan", "rest", "bills"]);
  expect(layers.reduce((s, l) => s + l.amount, 0)).toBe(2050);
  expect(layers.reduce((s, l) => s + l.share, 0)).toBeCloseTo(1);
  expect(layers[3].amount).toBe(150);
});

it("kategori Lainnya ikut digabung walau besar", () => {
  const list = [t(900, "lainnya"), ...["makanan", "belanja", "hiburan", "transport"].map((c, i) => t(100 - i, c))];
  const layers = strata({ transactions: list, bills }, now);
  expect(layers.map((l) => l.id)).toEqual(["makanan", "belanja", "hiburan", "rest"]);
  expect(layers[3].amount).toBe(997);
});

it("pembanding hanya sampai tanggal yang sama bulan lalu", () => {
  const list = [t(500, "makanan"), t(70, "makanan", "2026-11-22"), t(1000, "makanan", "2026-11-23")];
  expect(strata({ transactions: list, bills }, now)[0].before).toBe(70);
});

it("empat kategori tidak digabung, bulan kosong tidak punya lapisan", () => {
  expect(strata({ transactions: ["makanan", "belanja", "hiburan", "transport"].map((c) => t(10, c)), bills }, now)).toHaveLength(4);
  expect(strata({ transactions: [t(10, "makanan", "2026-11-01")], bills }, now)).toEqual([]);
});

it("teks terbaca di setiap lapisan", () => {
  for (let c = 1; c <= 4; c++) for (let i = 0; i < c; i++) expect(contrast(soilTone(i, c), [7, 20, 33])).toBeGreaterThan(5);
  expect(contrast(ROCK, [255, 255, 255])).toBeGreaterThan(5);
});

it("nama yang sama digabung tanpa peduli huruf besar", () => {
  const g = byName([t(10, "makanan", "2026-12-01", "Kopi"), t(15, "makanan", "2026-12-02", "kopi"), t(20, "makanan", "2026-12-02", "Nasi")], (x) => x.note);
  expect(g.map((x) => [x.name, x.amount, x.count])).toEqual([["Kopi", 25, 2], ["Nasi", 20, 1]]);
});
