import { toISO } from "./format";
import { newId } from "./ids";
import type { AppState, Budget, Goal, Transaction } from "./types";
import { tr } from "./i18n";

/** Deterministic PRNG so the demo dataset looks identical on every machine. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEFAULT_BUDGETS: Budget[] = [
  { categoryId: "makanan", limit: 2_500_000 },
  { categoryId: "transport", limit: 800_000 },
  { categoryId: "tagihan", limit: 1_200_000 },
  { categoryId: "hiburan", limit: 600_000 },
  { categoryId: "belanja", limit: 1_000_000 },
  { categoryId: "kesehatan", limit: 400_000 },
  { categoryId: "pendidikan", limit: 500_000 },
  { categoryId: "lainnya", limit: 300_000 },
];

/** Fungsi, bukan konstanta: catatan contoh mengikuti bahasa saat data demo dibuat. */
const expenseNotes = (): Record<string, string[]> => ({
  makanan: [tr("Kopi pagi"), tr("Makan siang kantor"), tr("Belanja bahan masak"), tr("Gofood malam"), tr("Nongkrong")],
  transport: [tr("Isi bensin"), tr("Ojek online"), tr("Tiket KRL"), tr("Parkir"), "Tol"],
  tagihan: [tr("Pulsa & kuota"), tr("Air PDAM"), tr("Token darurat"), tr("Iuran RT")],
  hiburan: [tr("Nonton bioskop"), tr("Main futsal"), tr("Buku baru"), tr("Konser")],
  belanja: [tr("Kaos baru"), tr("Skincare"), tr("Perabot dapur"), tr("Sepatu lari"), tr("Hadiah teman")],
  kesehatan: [tr("Vitamin"), tr("Kontrol dokter"), tr("Obat apotek")],
  pendidikan: [tr("Kursus online"), tr("Beli e-book"), tr("Seminar"), tr("Alat tulis")],
  lainnya: [tr("Donasi"), tr("Biaya admin bank"), tr("Servis motor"), tr("Titip beli")],
});

const CATEGORY_WEIGHTS: Array<{ id: string; weight: number; min: number; max: number }> = [
  { id: "makanan", weight: 30, min: 18_000, max: 145_000 },
  { id: "transport", weight: 16, min: 12_000, max: 90_000 },
  { id: "tagihan", weight: 8, min: 90_000, max: 420_000 },
  { id: "hiburan", weight: 11, min: 25_000, max: 180_000 },
  { id: "belanja", weight: 14, min: 60_000, max: 380_000 },
  { id: "kesehatan", weight: 6, min: 35_000, max: 220_000 },
  { id: "pendidikan", weight: 7, min: 50_000, max: 300_000 },
  { id: "lainnya", weight: 8, min: 20_000, max: 150_000 },
];

const TOTAL_WEIGHT = CATEGORY_WEIGHTS.reduce((s, c) => s + c.weight, 0);

function pickCategory(r: number) {
  let acc = 0;
  const target = r * TOTAL_WEIGHT;
  for (const c of CATEGORY_WEIGHTS) {
    acc += c.weight;
    if (target <= acc) return c;
  }
  return CATEGORY_WEIGHTS[0];
}

function roundTo(value: number, step: number) {
  return Math.max(step, Math.round(value / step) * step);
}

/**
 * Six months of believable activity for a first-jobber in Indonesia.
 * Generated once on first run, then owned by the user in localStorage.
 */
export function buildSeedTransactions(now = new Date()): Transaction[] {
  const rand = mulberry32(20260823);
  const out: Transaction[] = [];
  const id = () => newId();

  for (let back = 5; back >= 0; back--) {
    const anchor = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const year = anchor.getFullYear();
    const month = anchor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const isCurrentMonth = back === 0;
    // Only fill the current month up to today, so "sisa anggaran" stays meaningful.
    const lastDay = isCurrentMonth ? now.getDate() : daysInMonth;

    // --- Pemasukan ---
    const payday = Math.min(25, lastDay);
    if (payday >= 1) {
      out.push({
        id: id(),
        type: "in",
        amount: 8_500_000,
        categoryId: "gaji",
        note: tr("Gaji bulanan"),
        date: toISO(new Date(year, month, payday)),
        createdAt: new Date(year, month, payday, 9).getTime(),
      });
    }
    if (rand() > 0.45 && lastDay >= 12) {
      const day = 4 + Math.floor(rand() * Math.min(14, lastDay - 4));
      out.push({
        id: id(),
        type: "in",
        amount: roundTo(900_000 + rand() * 2_600_000, 50_000),
        categoryId: "freelance",
        note: tr("Proyek desain sampingan"),
        date: toISO(new Date(year, month, Math.max(1, day))),
        createdAt: new Date(year, month, Math.max(1, day), 14).getTime(),
      });
    }
    if (back === 2 && lastDay >= 20) {
      out.push({
        id: id(),
        type: "in",
        amount: 4_250_000,
        categoryId: "bonus",
        note: "THR",
        date: toISO(new Date(year, month, 20)),
        createdAt: new Date(year, month, 20, 10).getTime(),
      });
    }

    // --- Tagihan rutin: tanggal dan nominal tetap, supaya Bills bisa mendeteksinya ---
    for (const b of recurring()) {
      if (b.day > lastDay) continue;
      const amount = b.vary ? roundTo(b.amount * (0.9 + rand() * 0.2), 1_000) : b.amount;
      out.push({
        id: id(),
        type: "out",
        amount,
        categoryId: b.categoryId,
        note: b.note,
        date: toISO(new Date(year, month, b.day)),
        createdAt: new Date(year, month, b.day, 10).getTime(),
      });
    }

    // --- Pengeluaran ---
    const count = 34 + Math.floor(rand() * 14);
    const scaled = isCurrentMonth ? Math.round((count * lastDay) / daysInMonth) : count;
    for (let i = 0; i < scaled; i++) {
      const cat = pickCategory(rand());
      const day = 1 + Math.floor(rand() * lastDay);
      const notes = expenseNotes()[cat.id] ?? [tr("Pengeluaran")];
      out.push({
        id: id(),
        type: "out",
        amount: roundTo(cat.min + rand() * (cat.max - cat.min), 1_000),
        categoryId: cat.id,
        note: notes[Math.floor(rand() * notes.length)],
        date: toISO(new Date(year, month, Math.min(day, lastDay))),
        createdAt: new Date(year, month, Math.min(day, lastDay), 8 + Math.floor(rand() * 12)).getTime(),
      });
    }
  }

  return out.sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date.localeCompare(b.date)));
}

/** Tagihan bulanan di data contoh. Fungsi, supaya catatannya ikut bahasa saat dibuat. */
const recurring = () => [
  { note: tr("Sewa kos"), categoryId: "tagihan", amount: 1_500_000, day: 5, vary: false, tracked: true },
  { note: tr("Internet rumah"), categoryId: "tagihan", amount: 350_000, day: 10, vary: false, tracked: true },
  { note: "Netflix", categoryId: "hiburan", amount: 65_000, day: 4, vary: false, tracked: true },
  { note: tr("Listrik"), categoryId: "tagihan", amount: 330_000, day: 18, vary: true, tracked: true },
  { note: tr("Gym bulanan"), categoryId: "kesehatan", amount: 250_000, day: 1, vary: false, tracked: false },
  { note: "Spotify", categoryId: "hiburan", amount: 54_990, day: 12, vary: false, tracked: false },
];

/** Dua tagihan sengaja tidak dilacak, supaya saran "Looks like a bill" ikut tampil di demo. */
function seedTracked(): string[] {
  return recurring()
    .filter((b) => b.tracked)
    .map((b) => b.note.trim().toLowerCase());
}

export function buildSeedGoals(now = new Date()): Goal[] {
  const y = now.getFullYear();
  const mk = (monthsAhead: number) => toISO(new Date(y, now.getMonth() + monthsAhead, 1));
  const past = (monthsBack: number, day = 25) =>
    toISO(new Date(y, now.getMonth() - monthsBack, day));

  return [
    {
      id: newId(),
      name: tr("Dana Darurat"),
      target: 30_000_000,
      deadline: mk(14),
      colorVar: "--cat-3",
      deposits: [
        { id: newId(), amount: 2_500_000, date: past(5), note: tr("Setoran awal") },
        { id: newId(), amount: 1_500_000, date: past(4), note: tr("Sisa gaji") },
        { id: newId(), amount: 1_500_000, date: past(3), note: tr("Sisa gaji") },
        { id: newId(), amount: 1_500_000, date: past(2), note: tr("Bonus THR") },
        { id: newId(), amount: 1_500_000, date: past(1), note: tr("Sisa gaji") },
      ],
    },
    {
      id: newId(),
      name: tr("Tabungan Nikah"),
      target: 80_000_000,
      deadline: mk(26),
      colorVar: "--cat-5",
      deposits: [
        { id: newId(), amount: 2_500_000, date: past(5, 26), note: tr("Patungan") },
        { id: newId(), amount: 2_000_000, date: past(3, 26), note: tr("Patungan") },
        { id: newId(), amount: 2_500_000, date: past(2, 26), note: "THR" },
        { id: newId(), amount: 2_000_000, date: past(1, 26), note: tr("Patungan") },
      ],
    },
    {
      id: newId(),
      name: tr("Liburan Bali"),
      target: 12_000_000,
      deadline: mk(6),
      colorVar: "--cat-4",
      deposits: [
        { id: newId(), amount: 1_200_000, date: past(4, 27), note: tr("Nabung rutin") },
        { id: newId(), amount: 1_400_000, date: past(2, 27), note: tr("Nabung rutin") },
        { id: newId(), amount: 1_600_000, date: past(1, 27), note: tr("Freelance") },
      ],
    },
  ];
}

export function buildSeedState(now = new Date()): AppState {
  return {
    transactions: buildSeedTransactions(now),
    budgets: DEFAULT_BUDGETS,
    goals: [],
    bills: { tracked: seedTracked(), dismissed: [], manual: [] },
    settings: { name: "Rivardo", theme: "langit", privacy: false, heroMetric: "keluar", homeChart: "laju", avatar: "", uiVersion: 4, language: "en" },
  };
}

export function emptyState(): AppState {
  return {
    transactions: [],
    budgets: DEFAULT_BUDGETS,
    goals: [],
    bills: { tracked: [], dismissed: [], manual: [] },
    settings: { name: tr("Kamu"), theme: "langit", privacy: false, heroMetric: "keluar", homeChart: "laju", avatar: "", uiVersion: 4, language: "en" },
  };
}
