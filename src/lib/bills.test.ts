import { describe, expect, it } from "vitest";
import { billSuggestions, trackedBills } from "./bills";
import type { BillsState, Transaction } from "./types";

let n = 0;
const tx = (type: "in" | "out", amount: number, note: string, date: string, categoryId = "lainnya"): Transaction => ({
  id: `t${++n}`,
  type,
  amount,
  note,
  date,
  categoryId,
  createdAt: n,
});
const pad = (d: number) => String(d).padStart(2, "0");
const at = (iso: string) => new Date(`${iso}T09:00:00`);
const bills = (tracked: string[], manual: BillsState["manual"] = []): BillsState => ({ tracked, dismissed: [], manual });

describe("hitung uang", () => {
  it("selisih hitung uang tidak pernah jadi tagihan", () => {
    const list = ["10", "11", "12"].map((m) => ({ ...tx("out", 50_000, "Selisih", `2026-${m}-05`), adjust: true }));
    expect(billSuggestions({ transactions: list, bills: bills([]) })).toHaveLength(0);
  });
});

describe("tagihan", () => {
  const power = [150_000, 160_000, 155_000].map((a, i) => tx("out", a, "Listrik", `2026-${pad(9 + i)}-18`));

  it("tetap dilacak saat nominal naik, tanggal mundur, atau dibayar dua kali", () => {
    const list = [...power, tx("out", 320_000, "Listrik", "2026-12-27"), tx("out", 50_000, "Listrik", "2026-12-28")];
    const [b] = trackedBills({ transactions: list, bills: bills(["listrik"]) }, at("2026-12-29"));
    expect(b.name).toBe("Listrik");
    expect(b.paid).toBe(true);
  });

  it("pola baru tetap harus rapi untuk disarankan", () => {
    const messy = [...power, tx("out", 320_000, "Listrik", "2026-12-18")];
    expect(billSuggestions({ transactions: power, bills: bills([]) })).toHaveLength(1);
    expect(billSuggestions({ transactions: messy, bills: bills([]) })).toHaveLength(0);
  });

  it("tagihan yang ditolak tidak muncul lagi", () => {
    const state = { transactions: power, bills: { tracked: [], dismissed: ["listrik"], manual: [] } };
    expect(trackedBills(state)).toHaveLength(0);
    expect(billSuggestions(state)).toHaveLength(0);
  });
});

describe("tagihan yang baru ditambahkan", () => {
  const manual = { key: "wifi", name: "Wifi", categoryId: "tagihan", amount: 300_000, day: 5 };
  const state = (from?: string) => ({ transactions: [], bills: { tracked: [], dismissed: [], manual: [{ ...manual, from }] } });
  it("tanggal yang sudah lewat tidak langsung telat", () => {
    const now = new Date(2026, 11, 25);
    expect(trackedBills(state("2027-01"), now)[0]).toMatchObject({ paid: true, paidOn: null, daysUntil: 11 });
    expect(trackedBills(state(), now)[0]).toMatchObject({ paid: false, daysUntil: -20 });
  });
  it("mulai ditagih di bulan pertamanya", () => {
    expect(trackedBills(state("2027-01"), new Date(2027, 0, 7))[0]).toMatchObject({ paid: false, daysUntil: -2 });
  });
});
