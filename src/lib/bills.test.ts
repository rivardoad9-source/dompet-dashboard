import { describe, expect, it } from "vitest";
import { billSuggestions, safeToSpend, trackedBills } from "./bills";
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

/** Tiga bulan pemasukan 4,5 juta, kos 950 ribu, listrik 200 ribu, belanja harian rata. */
function steady(until: string, daily = 70_000) {
  const all: Transaction[] = [];
  for (const m of ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]) {
    all.push(tx("out", 950_000, "Kos", `${m}-05`), tx("in", 4_500_000, "Klien", `${m}-08`), tx("out", 200_000, "Listrik", `${m}-18`));
    for (let d = 1; d <= 28; d++) all.push(tx("out", daily, `makan ${d % 5}`, `${m}-${pad(d)}`));
  }
  return all.filter((t) => t.date < until);
}
const balance = (list: Transaction[]) => list.reduce((s, t) => s + (t.type === "in" ? t.amount : -t.amount), 0);
const safe = (date: string, list = steady(date)) =>
  safeToSpend({ transactions: list, bills: bills(["kos", "listrik"]) }, balance(list), at(date))!;

describe("safeToSpend", () => {
  it("tidak melonjak di akhir bulan lalu jatuh di tanggal 1", () => {
    const values = ["2026-12-15", "2026-12-20", "2026-12-25", "2026-12-28", "2026-12-30", "2026-12-31", "2027-01-01"].map((d) => safe(d).perDay);
    for (let i = 1; i < values.length; i++) {
      expect(values[i] / values[i - 1]).toBeGreaterThan(0.6);
      expect(values[i] / values[i - 1]).toBeLessThan(1.6);
    }
  });

  it("tidak pernah lebih longgar daripada membagi sisa bulan ini", () => {
    for (let d = 1; d <= 31; d++) {
      const s = safe(`2026-12-${pad(d)}`);
      const month = Math.min(
        Math.max(0, s.avgIncome - s.fixedBills - s.spentBefore) / s.daysLeft,
        Math.max(0, s.cashMorning - s.unpaidBills) / s.daysLeft,
      );
      expect(s.perDay).toBeLessThanOrEqual(month);
    }
  });

  it("menyisihkan kos tanggal 5 saat cash dihitung di tanggal 31", () => {
    const list = steady("2026-12-31");
    const s = safeToSpend({ transactions: list, bills: bills(["kos", "listrik"]) }, 1_300_000, at("2026-12-31"))!;
    expect(s.limitedBy).toBe("cash");
    expect(s.cashNextBills).toBe(1_150_000);
    expect(s.perDay).toBe(5_000);
  });

  it("jatah tidak minus dan belanja berlebih tidak meminjam bulan depan", () => {
    const list = [...steady("2026-12-20"), tx("out", 5_000_000, "Laptop", "2026-12-19")];
    const s = safeToSpend({ transactions: list, bills: bills(["kos", "listrik"]) }, 9_000_000, at("2026-12-20"))!;
    expect(s.perDay).toBe(0);
    expect(s.incomeNext).toBe(0);
  });

  it("rincian di layar bisa dijumlah ulang menjadi angka per hari", () => {
    for (const d of ["2026-12-01", "2026-12-15", "2026-12-31"]) {
      const s = safe(d);
      expect((s.avgIncome - s.fixedBills - s.spentBefore + s.incomeNext) / s.incomeDays).toBeCloseTo(s.perDayIncome, 4);
      expect((s.cashMorning - s.unpaidBills - s.cashNextBills) / s.cashDays).toBeCloseTo(s.perDayCash, 4);
    }
  });

  it("null kalau belum ada bulan sebelumnya", () => {
    expect(safeToSpend({ transactions: [tx("in", 1, "a", "2026-12-01")], bills: bills([]) }, 1, at("2026-12-02"))).toBeNull();
  });
});

describe("pengguna baru", () => {
  const start = [{ ...tx("in", 900_000, "Uang awal", "2026-12-20"), opening: true }];

  it("perkiraan pemasukan dipakai sampai ada riwayat, uang awal bukan pemasukan", () => {
    const s = safeToSpend({ transactions: start, bills: bills([]) }, 900_000, at("2026-12-22"), 4_000_000)!;
    expect(s.months).toEqual([]);
    expect(s.perDay).toBe(30_000);
    expect(safeToSpend({ transactions: start, bills: bills([]) }, 900_000, at("2027-01-10"), 4_000_000)!.avgIncome).toBe(4_000_000);
  });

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
