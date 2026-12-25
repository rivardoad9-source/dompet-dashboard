import { toISO } from "./format";
import type { AppState, BillsState, ManualBill, Transaction } from "./types";

/**
 * Tagihan rutin, Recap bulanan, dan Safe to spend.
 *
 * Semuanya dihitung dari riwayat transaksi setiap kali dibaca. Tidak ada
 * angka yang disimpan terpisah, jadi mengedit atau menghapus satu transaksi
 * langsung tercermin di ketiganya tanpa sinkronisasi apa pun.
 */

export const EMPTY_BILLS: BillsState = { tracked: [], dismissed: [], manual: [] };

/** Catatan transaksi adalah identitas tagihan: "Netflix" bulan ini = "Netflix" bulan lalu. */
export function billKey(t: Pick<Transaction, "note">): string {
  return (t.note || "").trim().toLowerCase();
}

export interface DetectedBill {
  key: string;
  name: string;
  categoryId: string;
  amount: number;
  /** Tanggal tengah (median) pembayaran setiap bulan. */
  day: number;
  /** Bulan-bulan saat tagihan ini dibayar, `YYYY-MM`, urut naik. */
  months: string[];
  /** Pembayaran, terbaru dulu. */
  payments: Transaction[];
  manual: boolean;
  from?: string;
}

const parseDay = (iso: string) => Number(iso.slice(8, 10));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};
const newestFirst = (a: Transaction, b: Transaction) =>
  b.date.localeCompare(a.date) || b.createdAt - a.createdAt;

/**
 * Pengeluaran dianggap tagihan rutin kalau catatannya sama, muncul tepat
 * sekali di setiap bulan selama minimal dua bulan, nominalnya tidak bergeser
 * lebih dari 20%, dan tanggalnya tidak melenceng lebih dari empat hari.
 *
 * "Tepat sekali per bulan" yang memisahkan tagihan dari kebiasaan: kopi yang
 * dibeli lima kali sebulan bukan tagihan, sekalipun catatannya selalu sama.
 *
 * Syarat itu hanya untuk mengenali tagihan BARU. Yang kuncinya ada di
 * `tracked` sudah dipastikan pengguna, jadi tetap muncul walau nominalnya
 * naik, tanggalnya mundur, atau dibayar dua kali dalam sebulan. Tanpa ini
 * listrik yang naik 30% hilang diam-diam dari daftar dan dari Safe to spend.
 */
export function detectBills(transactions: Transaction[], tracked: ReadonlySet<string> = new Set()): DetectedBill[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.type !== "out" || t.adjust) continue;
    const k = billKey(t);
    if (!k) continue;
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }

  const out: DetectedBill[] = [];
  for (const [key, list] of groups) {
    const months = new Set(list.map((t) => t.date.slice(0, 7)));
    const known = tracked.has(key);
    if (!known && (months.size < 2 || list.length !== months.size)) continue;
    const amt = median(list.map((t) => t.amount));
    if (!known && !list.every((t) => Math.abs(t.amount - amt) <= amt * 0.2)) continue;
    const day = median(list.map((t) => parseDay(t.date)));
    if (!known && !list.every((t) => Math.abs(parseDay(t.date) - day) <= 4)) continue;
    const payments = [...list].sort(newestFirst);
    out.push({
      key,
      name: payments[0].note.trim(),
      categoryId: payments[0].categoryId,
      amount: payments[0].amount,
      day,
      months: [...months].sort(),
      payments,
      manual: false,
    });
  }
  return out;
}

export interface BillStatus extends DetectedBill {
  /** Beres untuk bulan ini: sudah dibayar, atau baru ditagih mulai bulan depan. */
  paid: boolean;
  /** Pembayaran bulan ini, kalau ada. */
  paidOn: string | null;
  /** Jatuh tempo berikutnya: bulan depan kalau sudah dibayar. */
  due: Date;
  /** Selisih hari dari hari ini ke jatuh tempo. Negatif berarti terlambat. */
  daysUntil: number;
}

const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

function withStatus(b: DetectedBill, now: Date): BillStatus {
  const thisMonth = toISO(now).slice(0, 7);
  const paidTx = b.payments.find((t) => t.date.startsWith(thisMonth)) ?? null;
  const y = now.getFullYear();
  const m = now.getMonth();
  const paid = Boolean(paidTx) || (b.from ?? "") > thisMonth;
  const due = paid
    ? new Date(y, m + 1, Math.min(b.day, daysIn(y, m + 1)))
    : new Date(y, m, Math.min(b.day, daysIn(y, m)));
  const today = new Date(y, m, now.getDate());
  return {
    ...b,
    paid,
    paidOn: paidTx?.date ?? null,
    due,
    daysUntil: Math.round((due.getTime() - today.getTime()) / 86_400_000),
  };
}

function manualAsDetected(mb: ManualBill, transactions: Transaction[]): DetectedBill {
  const payments = transactions
    .filter((t) => t.type === "out" && billKey(t) === mb.key)
    .sort(newestFirst);
  return {
    key: mb.key,
    name: mb.name,
    categoryId: mb.categoryId,
    amount: mb.amount,
    day: mb.day,
    months: [...new Set(payments.map((t) => t.date.slice(0, 7)))].sort(),
    payments,
    manual: true,
    from: mb.from,
  };
}

/** Tagihan yang dilacak: belum dibayar dulu (paling dekat jatuh tempo), lalu yang sudah. */
export function trackedBills(state: Pick<AppState, "transactions" | "bills">, now = new Date()): BillStatus[] {
  const tracked = new Set(state.bills.tracked);
  const manualKeys = new Set(state.bills.manual.map((b) => b.key));
  const detected = detectBills(state.transactions, tracked).filter((b) => tracked.has(b.key) && !manualKeys.has(b.key));
  const manual = state.bills.manual.map((mb) => manualAsDetected(mb, state.transactions));
  return [...detected, ...manual]
    .map((b) => withStatus(b, now))
    .sort((a, b) => Number(a.paid) - Number(b.paid) || a.due.getTime() - b.due.getTime());
}

/** Pola berulang yang belum diputuskan pengguna. */
export function billSuggestions(state: Pick<AppState, "transactions" | "bills">): DetectedBill[] {
  const skip = new Set([...state.bills.tracked, ...state.bills.dismissed, ...state.bills.manual.map((b) => b.key)]);
  return detectBills(state.transactions).filter((b) => !skip.has(b.key));
}

/** Kunci semua tagihan yang dilacak, untuk memisahkan belanja tetap dari belanja harian. */
export function billKeys(state: Pick<AppState, "transactions" | "bills">): Set<string> {
  return new Set(trackedBills(state).map((b) => b.key));
}

/* ==========================================================================
   Safe to spend
   ========================================================================== */

export interface SafeToSpend {
  /** Bulan yang dipakai untuk rata-rata, terbaru dulu. Kosong = memakai perkiraan pengguna. */
  months: string[];
  avgIncome: number;
  fixedBills: number;
  unpaidBills: number;
  /** Belanja harian bulan ini sebelum hari ini, tanpa tagihan. */
  spentBefore: number;
  spentToday: number;
  daysLeft: number;
  /** Jalur pemasukan per hari, sudah memperhitungkan awal bulan depan. */
  perDayIncome: number;
  /** Pembagi jalur pemasukan: sisa hari bulan ini, atau `WINDOW_DAYS`. */
  incomeDays: number;
  /** Jatah hari-hari bulan depan yang ikut dihitung. 0 kalau hanya bulan ini. */
  incomeNext: number;
  /** Uang tunai pagi ini (sebelum belanja hari ini). */
  cashMorning: number;
  /** Jalur cash per hari, setelah menyisihkan tagihan yang akan datang. */
  perDayCash: number;
  /** Pembagi jalur cash: sisa hari bulan ini, atau `WINDOW_DAYS`. */
  cashDays: number;
  /** Tagihan awal bulan depan yang disisihkan. 0 kalau hanya bulan ini. */
  cashNextBills: number;
  /** Batas harian: yang lebih kecil dari dua jalur, dibulatkan ke bawah per Rp1.000. */
  perDay: number;
  limitedBy: "income" | "cash";
  /** Sisa untuk hari ini. Negatif berarti melewati batas. */
  leftToday: number;
}

/** Yang lebih kecil antara membagi sisa bulan ini dan membagi 30 hari ke depan. */
function tighter(room: number, daysLeft: number, nextMonth: number) {
  const month = { perDay: room / daysLeft, days: daysLeft, ahead: false };
  if (daysLeft >= WINDOW_DAYS) return month;
  const ahead = { perDay: Math.max(0, room + nextMonth) / WINDOW_DAYS, days: WINDOW_DAYS, ahead: true };
  return ahead.perDay < month.perDay ? ahead : month;
}

/** Uang yang ada harus cukup untuk sedikitnya sekian hari ke depan. */
export const WINDOW_DAYS = 30;

/**
 * Pemasukan tidak menentu, jadi acuannya rata-rata tiga bulan terakhir yang
 * punya catatan, bukan pemasukan bulan ini. Bulan sebelum pengguna mulai
 * mencatat dilewati supaya rata-ratanya tidak terseret nol.
 *
 * Rata-rata bisa menjanjikan uang yang tidak ada di tangan, maka hasilnya
 * dibandingkan dengan cash nyata dikurangi tagihan yang belum dibayar, dan
 * yang dipakai yang lebih kecil.
 *
 * Kedua jalur juga melihat 30 hari ke depan, tidak berhenti di akhir bulan.
 * Kalau hanya dibagi sisa hari bulan ini, seluruh sisa jatah "aman" dihabiskan
 * di tanggal 31 (pernah: Rp1.250.000, lalu Rp108.000 besoknya) padahal kos
 * jatuh tempo tanggal 5. Setiap jalur memakai hasil yang lebih kecil antara
 * hitungan bulan ini dan hitungan 30 hari, jadi angkanya tidak pernah lebih
 * longgar daripada hitungan bulan ini saja.
 *
 * @returns null kalau belum ada satu bulan pun yang bisa dijadikan acuan.
 */
export function safeToSpend(
  state: Pick<AppState, "transactions" | "bills">,
  balance: number,
  now = new Date(),
  incomeGuess = 0,
): SafeToSpend | null {
  const y = now.getFullYear();
  const m = now.getMonth();
  const today = toISO(now);
  const thisMonth = today.slice(0, 7);
  const tx = state.transactions;

  const months = [1, 2, 3]
    .map((i) => toISO(new Date(y, m - i, 1)).slice(0, 7))
    .filter((k) => tx.some((t) => !t.opening && t.date.startsWith(k)));

  const avgIncome = months.length
    ? tx.filter((t) => t.type === "in" && !t.opening && months.includes(t.date.slice(0, 7))).reduce((s, t) => s + t.amount, 0) / months.length
    : incomeGuess;
  if (avgIncome <= 0) return null;

  const bills = trackedBills(state, now);
  const keys = new Set(bills.map((b) => b.key));
  const fixedBills = bills.reduce((s, b) => s + b.amount, 0);
  const unpaidBills = bills.filter((b) => !b.paid).reduce((s, b) => s + b.amount, 0);

  const daily = tx.filter((t) => t.type === "out" && t.date.startsWith(thisMonth) && !keys.has(billKey(t)));
  const spentBefore = daily.filter((t) => t.date < today).reduce((s, t) => s + t.amount, 0);
  const spentToday = daily.filter((t) => t.date === today).reduce((s, t) => s + t.amount, 0);

  const daysLeft = daysIn(y, m) - now.getDate() + 1;
  const cashMorning = balance + spentToday;
  const daysNext = Math.max(0, WINDOW_DAYS - daysLeft);

  const monthRoom = Math.max(0, avgIncome - fixedBills - spentBefore);
  const nextRoom = (Math.max(0, avgIncome - fixedBills) / WINDOW_DAYS) * daysNext;
  const income = tighter(monthRoom, daysLeft, nextRoom);

  const nextMonthDays = daysIn(y, m + 1);
  const nextBills = bills
    .filter((b) => Math.min(b.day, nextMonthDays) <= daysNext)
    .reduce((s, b) => s + b.amount, 0);
  const cash = tighter(Math.max(0, cashMorning - unpaidBills), daysLeft, -nextBills);

  const perDayIncome = income.perDay;
  const perDayCash = cash.perDay;
  const perDay = Math.floor(Math.min(perDayIncome, perDayCash) / 1000) * 1000;

  return {
    months,
    avgIncome,
    fixedBills,
    unpaidBills,
    spentBefore,
    spentToday,
    daysLeft,
    perDayIncome,
    incomeDays: income.days,
    incomeNext: income.ahead ? nextRoom : 0,
    cashMorning,
    perDayCash,
    cashDays: cash.days,
    cashNextBills: cash.ahead ? nextBills : 0,
    perDay,
    limitedBy: perDayCash < perDayIncome ? "cash" : "income",
    leftToday: perDay - spentToday,
  };
}

/* ==========================================================================
   Recap bulanan
   ========================================================================== */

export interface CategoryTotal {
  categoryId: string;
  amount: number;
  count: number;
}

export interface MonthRecap {
  key: string;
  count: number;
  /** Berapa kali uang keluar. */
  outCount: number;
  spent: number;
  income: number;
  prevSpent: number;
  /** Belanja di luar tagihan yang dilacak. */
  everyday: number;
  fixed: number;
  /** Kategori belanja di luar tagihan, terbesar dulu. */
  categories: CategoryTotal[];
  /** Total belanja per tanggal, indeks 0 = tanggal 1. */
  byDay: number[];
  biggestDay: number;
  biggestTx: Transaction | null;
  noSpendDays: number;
  /** Hari dalam seminggu tanggal 1 jatuh, Senin = 0. */
  firstWeekday: number;
  /** Jumlah hari yang sudah lewat (bulan berjalan) atau seluruh bulan. */
  daysCounted: number;
}

export function monthRecap(state: Pick<AppState, "transactions" | "bills">, key: string, now = new Date()): MonthRecap {
  const [y, mo] = key.split("-").map(Number);
  const dim = daysIn(y, mo - 1);
  const isCurrent = key === toISO(now).slice(0, 7);
  const daysCounted = isCurrent ? now.getDate() : dim;

  const inMonth = state.transactions.filter((t) => t.date.startsWith(key));
  const outs = inMonth.filter((t) => t.type === "out");
  const sum = (xs: Transaction[]) => xs.reduce((s, t) => s + t.amount, 0);
  const prevKey = toISO(new Date(y, mo - 2, 1)).slice(0, 7);

  const keys = billKeys(state);
  const everydayTx = outs.filter((t) => !keys.has(billKey(t)));
  const cats = new Map<string, CategoryTotal>();
  for (const t of everydayTx) {
    const c = cats.get(t.categoryId) ?? { categoryId: t.categoryId, amount: 0, count: 0 };
    c.amount += t.amount;
    c.count += 1;
    cats.set(t.categoryId, c);
  }

  const byDay = Array.from({ length: dim }, (_, i) => sum(outs.filter((t) => parseDay(t.date) === i + 1)));
  let biggestDay = 0;
  byDay.forEach((v, i) => {
    if (v > byDay[biggestDay]) biggestDay = i;
  });
  const biggestIso = `${key}-${String(biggestDay + 1).padStart(2, "0")}`;
  const biggestTx = outs.filter((t) => t.date === biggestIso).sort((a, b) => b.amount - a.amount)[0] ?? null;

  return {
    key,
    count: inMonth.length,
    outCount: outs.length,
    spent: sum(outs),
    income: sum(inMonth.filter((t) => t.type === "in" && !t.opening)),
    prevSpent: sum(state.transactions.filter((t) => t.type === "out" && t.date.startsWith(prevKey))),
    everyday: sum(everydayTx),
    fixed: sum(outs) - sum(everydayTx),
    categories: [...cats.values()].sort((a, b) => b.amount - a.amount),
    byDay,
    biggestDay,
    biggestTx,
    noSpendDays: byDay.slice(0, daysCounted).filter((v) => !v).length,
    firstWeekday: (new Date(y, mo - 1, 1).getDay() + 6) % 7,
    daysCounted,
  };
}

/** Bulan yang sudah selesai dan punya catatan, terbaru dulu. */
export function pastMonths(transactions: Transaction[], now = new Date()): string[] {
  const current = toISO(now).slice(0, 7);
  return [...new Set(transactions.map((t) => t.date.slice(0, 7)))].filter((k) => k < current).sort().reverse();
}
