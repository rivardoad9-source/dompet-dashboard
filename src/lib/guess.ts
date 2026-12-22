import { billKey, detectBills } from "./bills";
import { categoriesOfType } from "./categories";
import { toISO } from "./format";
import type { Transaction, TxType } from "./types";

/**
 * Tebakan kecil dari riwayat pengguna sendiri: kategori, belanja yang biasa di
 * jam ini, dan hari yang lupa dicatat. Semuanya hanya usulan. Tebakan kategori
 * selalu ditandai di layar, dan tanpa petunjuk yang cukup hasilnya null.
 */

const DAY = 86_400_000;
const daysAgo = (now: Date, n: number) => toISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
export const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;

/** Jam pencatatan, kalau dicatat di hari yang sama. Catatan susulan tidak punya jam yang berarti. */
function txHour(t: Transaction): number | null {
  if (!t.createdAt) return null;
  const d = new Date(t.createdAt);
  return toISO(d) === t.date ? hourOf(d) : null;
}

const newer = (a: Transaction, b: Transaction) => a.date > b.date || (a.date === b.date && a.createdAt > b.createdAt);

/** Kategori dari catatan yang persis sama sebelumnya. */
export function categoryFromNote(transactions: Transaction[], type: TxType, note: string): string | null {
  const key = note.trim().toLowerCase();
  if (!key) return null;
  let last: Transaction | null = null;
  for (const t of transactions) {
    if (t.type === type && billKey(t) === key && (!last || newer(t, last))) last = t;
  }
  // Kategori dari berkas impor bisa tidak dikenal; memilihnya berarti memilih yang tidak terlihat.
  const known = categoriesOfType(type).some((c) => c.id === last?.categoryId);
  return last && known ? last.categoryId : null;
}

const WORDS: Record<string, string> = {
  makanan: "kopi|coffee|nasi|makan|mie|bakmi|ayam|bakso|sate|snack|jajan|lunch|dinner|breakfast|minum|warteg|padang",
  transport: "gojek|grab|ojek|ojol|bensin|fuel|pertalite|parkir|parking|tol|bus|kereta|krl|mrt|maxim",
  tagihan: "listrik|electricity|wifi|internet|pulsa|kuota|kos|sewa|rent|pdam|token",
  hiburan: "film|cinema|bioskop|game|konser|spotify|netflix",
  belanja: "baju|shopee|tokopedia|sepatu|kaos",
  kesehatan: "obat|dokter|apotek|pharmacy|gym|vitamin|bpjs",
  pendidikan: "buku|book|print|fotokopi|kuliah|kursus|course",
};
const RULES = Object.entries(WORDS).map(([id, words]) => [id, new RegExp(`\\b(${words})\\b`)] as const);

/**
 * Kategori yang paling mungkin: catatan yang sama, lalu kata umum, lalu
 * nominal dan jam yang mirip. Usulan dari nominal hanya dipakai kalau satu
 * kategori jelas unggul.
 */
export function guessCategory(
  transactions: Transaction[],
  form: { type: TxType; amount: number; note: string },
  now = new Date(),
): string | null {
  const exact = categoryFromNote(transactions, form.type, form.note);
  if (exact) return exact;
  const note = form.note.trim().toLowerCase();
  if (note.length > 2 && form.type === "out") {
    const hit = RULES.find(([, re]) => re.test(note));
    if (hit) return hit[0];
  }
  if (!form.amount) return null;

  const since = daysAgo(now, 120);
  const known = new Set(categoriesOfType(form.type).map((c) => c.id));
  const score = new Map<string, number>();
  let total = 0;
  let n = 0;
  for (const t of transactions) {
    if (t.type !== form.type || t.opening || t.adjust || t.date < since || !known.has(t.categoryId)) continue;
    const h = txHour(t);
    const w = Math.exp(-Math.abs(Math.log(form.amount / t.amount)) * 4 - (h === null ? 0.5 : Math.abs(h - hourOf(now)) / 6));
    score.set(t.categoryId, (score.get(t.categoryId) ?? 0) + w);
    total += w;
    n++;
  }
  const best = [...score].sort((a, b) => b[1] - a[1])[0];
  return best && n >= 8 && best[1] / total >= 0.5 ? best[0] : null;
}

export interface Habit {
  tx: Transaction;
  count: number;
}

/** Belanja yang sering diulang, yang paling biasa di jam ini lebih dulu. Tagihan tidak ikut. */
export function habits(transactions: Transaction[], now = new Date()): Habit[] {
  const since = daysAgo(now, 45);
  const today = toISO(now);
  const recent = transactions.filter((t) => t.type === "out" && !t.adjust && t.note.trim() && t.date >= since && t.date <= today);
  const bills = new Set(detectBills(transactions).map((b) => b.key));
  const groups = new Map<string, { tx: Transaction; count: number; weight: number }>();
  for (const t of recent) {
    const key = billKey(t);
    if (bills.has(key)) continue;
    const h = txHour(t);
    const w = h === null ? 0.3 : Math.exp(-Math.abs(h - hourOf(now)) / 2.5);
    const g = groups.get(key);
    if (!g) groups.set(key, { tx: t, count: 1, weight: w });
    else {
      g.count++;
      g.weight += w;
      if (newer(t, g.tx)) g.tx = t;
    }
  }
  return [...groups.values()].filter((g) => g.count > 1).sort((a, b) => b.weight - a.weight);
}

/** Satu kebiasaan yang layak ditawarkan di Beranda: sering, nominalnya stabil, dan hari ini belum dicatat. */
export function usualNow(transactions: Transaction[], now = new Date()): Transaction | null {
  const today = toISO(now);
  const since = daysAgo(now, 45);
  for (const { tx, count } of habits(transactions, now)) {
    if (count < 3) continue;
    const same = transactions.filter((t) => t.type === "out" && billKey(t) === billKey(tx) && t.date >= since);
    const amounts = same.map((t) => t.amount);
    if (Math.max(...amounts) > Math.min(...amounts) * 1.8 || same.some((t) => t.date === today)) continue;
    return tx;
  }
  return null;
}

/** Hari kosong terdekat dalam tiga hari terakhir, setelah pengguna mulai mencatat. */
export function missedDay(transactions: Transaction[], noSpend: string[] = [], now = new Date()): string | null {
  const dates = new Set(transactions.filter((t) => !t.adjust).map((t) => t.date));
  for (let i = 1; i <= 3; i++) {
    const d = daysAgo(now, i);
    if (dates.has(d) || noSpend.includes(d)) continue;
    if (transactions.some((t) => t.date < d)) return d;
  }
  return null;
}

/** Uang fisik perlu dicocokkan lagi setelah seminggu. */
export function cashCheckDue(checkedAt: string | undefined, now = new Date()): boolean {
  if (!checkedAt) return true;
  return now.getTime() - new Date(`${checkedAt}T00:00:00`).getTime() >= 7 * DAY;
}
