import { dateLocale, getLang, tr } from "./i18n";
import type { BudgetStatus } from "./types";

const IDR = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const PLAIN = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Nama bulan dalam bahasa aktif. */
export function monthName(index: number): string {
  return (getLang() === "id" ? MONTHS_ID : MONTHS_EN)[index] ?? "";
}

/** Tiga huruf pertama nama bulan: "Des" / "Dec". */
export function monthShort(index: number): string {
  return monthName(index).slice(0, 3);
}

/** Nama hari dalam bahasa aktif, 0 = Minggu/Sunday. */
export function dayName(index: number): string {
  return (getLang() === "id" ? DAYS_ID : DAYS_EN)[index] ?? "";
}

/** Singkatan hari Senin–Minggu untuk grafik mingguan. */
export function weekdayShorts(): string[] {
  return getLang() === "id"
    ? ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
}

export const MASK = "Rp ••••••";

export function formatIDR(value: number, privacy = false): string {
  if (privacy) return MASK;
  return IDR.format(Math.round(value)).replace(/\s/g, " ");
}

/** `Rp 1,2 jt` — for tight spots like chart axes and stat chips. */
export function formatCompact(value: number, privacy = false): string {
  if (privacy) return "••••";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (getLang() === "en") {
    if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
    if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (abs >= 1_000) return `${sign}Rp ${Math.round(abs / 1_000)}K`;
    return `${sign}Rp ${PLAIN.format(abs)}`;
  }
  if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (abs >= 1_000) return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  return `${sign}Rp ${PLAIN.format(abs)}`;
}

/**
 * Ultra-short form for chart axes, where every pixel of width costs plot area.
 * `16 jt`, `4,5 jt`, `750 rb`, `0`.
 */
export function formatAxis(value: number, privacy = false): string {
  if (privacy) return "•••";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs === 0) return "0";
  if (abs >= 1_000_000) {
    const n = abs / 1_000_000;
    const en = getLang() === "en";
    const text = (n >= 10 ? Math.round(n).toString() : n.toFixed(1)).replace(/[.,]0$/, "");
    return en ? `${sign}${text}M` : `${sign}${text.replace(".", ",")} jt`;
  }
  if (abs >= 1_000) return getLang() === "en" ? `${sign}${Math.round(abs / 1_000)}K` : `${sign}${Math.round(abs / 1_000)} rb`;
  return `${sign}${Math.round(abs)}`;
}

/** Digits only, grouped — used inside the amount input. */
export function formatNumberInput(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  return PLAIN.format(Number(digits));
}

/**
 * Batas atas satu nominal: Rp 999.999.999.999.
 *
 * Bukan angka sembarangan. Tanpa batas, mengetik digit terus-menerus di kolom
 * nominal menghasilkan `Infinity` — dan `JSON.stringify(Infinity)` adalah
 * `null`, jadi begitu backup dipulihkan seluruh catatan berubah jadi `NaN`.
 * Batas ini juga menjaga penjumlahan tetap di bawah `Number.MAX_SAFE_INTEGER`,
 * supaya total tidak diam-diam meleset pada angka besar.
 */
export const MAX_AMOUNT = 999_999_999_999;

/**
 * Membersihkan angka apa pun menjadi nominal yang aman disimpan.
 *
 * Dipakai di setiap pintu masuk nominal — ketikan, impor, dan pemulihan
 * backup — supaya tidak ada satu jalur pun yang bisa memasukkan `NaN`,
 * `Infinity`, atau angka di luar jangkauan aman ke dalam data pengguna.
 */
export function clampAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_AMOUNT, Math.max(0, Math.round(Math.abs(value))));
}

export function parseNumberInput(value: string): number {
  const digits = value.replace(/\D/g, "");
  return digits ? clampAmount(Number(digits)) : 0;
}

/** `YYYY-MM` key used to bucket everything by month. */
export function monthKey(date: Date | string): string {
  const d = typeof date === "string" ? new Date(`${date}T00:00:00`) : date;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string, short = false): string {
  const [y, m] = key.split("-").map(Number);
  const name = monthName(m - 1);
  return short ? `${name.slice(0, 3)} ${String(y).slice(2)}` : `${name} ${y}`;
}

export function todayISO(): string {
  return toISO(new Date());
}

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return `${d.getDate()} ${monthShort(d.getMonth())} ${d.getFullYear()}`;
}

/** "Hari ini" / "Kemarin" / "Senin, 12 Mei" — used as transaction group headers. */
export function formatDateHuman(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return tr("Hari ini");
  if (diff === 1) return tr("Kemarin");
  if (diff > 1 && diff < 7) return `${dayName(d.getDay())}, ${d.getDate()} ${monthShort(d.getMonth())}`;
  return formatDate(iso);
}

/** Whole months between now and a deadline, floored at 1 so we never divide by zero. */
export function monthsUntil(deadlineISO: string): number {
  if (!deadlineISO) return 0;
  const now = new Date();
  const end = new Date(`${deadlineISO}T00:00:00`);
  const months =
    (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth());
  return Math.max(1, months);
}

export function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** PRD thresholds: <70% aman, 70–90% waspada, >90% overbudget. */
export function budgetStatus(pct: number): BudgetStatus {
  if (pct > 90) return "over";
  if (pct >= 70) return "warning";
  return "safe";
}

export const STATUS_META: Record<
  BudgetStatus,
  { label: string; colorVar: string; softVar: string }
> = {
  safe: {
    get label() {
      return tr("Aman");
    },
    colorVar: "--success",
    softVar: "--success-soft",
  },
  warning: {
    get label() {
      return tr("Waspada");
    },
    colorVar: "--warning",
    softVar: "--warning-soft",
  },
  over: {
    get label() {
      return tr("Overbudget");
    },
    colorVar: "--danger",
    softVar: "--danger-soft",
  },
};

/** Last `count` month keys, oldest first, ending at `from`. */
export function recentMonthKeys(count: number, from = new Date()): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(from.getFullYear(), from.getMonth() - i, 1);
    keys.push(monthKey(d));
  }
  return keys;
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

/** Angka tanpa "Rp", untuk daftar yang seluruhnya rupiah. */
export function plain(value: number, privacy = false): string {
  return privacy ? "•••••" : Math.round(value).toLocaleString("id-ID");
}

/** Singkatan pendek: 22k, 1.4M (Inggris) atau 22rb, 1,4jt (Indonesia). */
export function tiny(value: number, privacy = false): string {
  if (privacy) return "•••";
  const id = getLang() === "id";
  if (value >= 1e6) {
    const n = (value / 1e6).toFixed(1).replace(/\.0$/, "");
    return id ? `${n.replace(".", ",")}jt` : `${n}M`;
  }
  return value >= 1000 ? `${Math.round(value / 1000)}${id ? "rb" : "k"}` : String(Math.round(value));
}

/** Tanggal di tengah kalimat: "today", "yesterday", atau "Fri 18 Dec". */
export function dateInline(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const now = new Date();
  const diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - d.getTime()) / 86_400_000);
  if (diff === 0) return tr("hari ini");
  if (diff === 1) return tr("kemarin");
  const text = d.toLocaleDateString(dateLocale(), {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
  return text.replace(",", "");
}

export function shiftDay(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return toISO(new Date(y, m - 1, d + delta));
}
