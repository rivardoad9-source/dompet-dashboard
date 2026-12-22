import { billKey, trackedBills } from "./bills";
import type { AppState, Transaction } from "./types";

/**
 * Hitungan di balik gambar Horizon: daratan pengeluaran di Beranda, punggung
 * bukit di Rekap, lembar uang, dan warna langit. Tidak ada DOM di sini, jadi
 * semuanya bisa diuji.
 */

export type Pt = [x: number, y: number];

const pad = (n: number) => String(n).padStart(2, "0");
export const daysInMonth = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};

/** Belanja per tanggal dalam satu bulan, indeks 0 = tanggal 1. */
export function spendPerDay(transactions: Transaction[], key: string): number[] {
  const out = new Array<number>(daysInMonth(key)).fill(0);
  for (const t of transactions) {
    if (t.type !== "out" || !t.date.startsWith(key)) continue;
    const i = Number(t.date.slice(8, 10)) - 1;
    if (i < out.length) out[i] += t.amount;
  }
  return out;
}

/** Total berjalan, diawali 0 supaya indeksnya sama dengan tanggal. */
export function cumulative(days: number[]): number[] {
  let s = 0;
  return [0, ...days.map((v) => (s += v))];
}

/** Kemiringan di setiap titik, monoton: kurva tidak pernah turun di antara dua titik yang naik. */
function tangents(p: Pt[]): number[] {
  const n = p.length;
  const k = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0] || 1));
  return p.map((_, i) => {
    if (i === 0) return k[0] ?? 0;
    if (i === n - 1) return k[n - 2];
    return k[i - 1] * k[i] <= 0 ? 0 : (2 * k[i - 1] * k[i]) / (k[i - 1] + k[i]);
  });
}

const r1 = (n: number) => n.toFixed(1);

/** Path SVG yang melewati semua titik dengan halus. */
export function curve(p: Pt[]): string {
  const m = tangents(p);
  let s = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 1; i < p.length; i++) {
    const h = (p[i][0] - p[i - 1][0]) / 3;
    s += `C${r1(p[i - 1][0] + h)} ${r1(p[i - 1][1] + m[i - 1] * h)} ${r1(p[i][0] - h)} ${r1(p[i][1] - m[i] * h)} ${r1(p[i][0])} ${r1(p[i][1])}`;
  }
  return s;
}

/** Tinggi kurva di posisi pecahan `at` (indeks titik), tepat di garis yang digambar `curve`. */
export function onCurve(p: Pt[], at: number): number {
  if (p.length < 2) return p[0][1];
  const i = Math.max(0, Math.min(p.length - 2, Math.floor(at)));
  const t = at - i;
  const m = tangents(p);
  const h = p[i + 1][0] - p[i][0];
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
}

export interface HorizonData {
  /** Bulan ini, total berjalan dari tanggal 0 sampai hari ini. */
  now: number[];
  /** Bulan lalu, total berjalan sebulan penuh. */
  prev: number[];
  today: number;
  days: number;
  /** Perkiraan total akhir bulan: laju harian ditambah tagihan yang belum dibayar. */
  end: number;
  max: number;
}

export function horizonData(state: Pick<AppState, "transactions" | "bills">, now = new Date()): HorizonData {
  const key = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevKey = `${last.getFullYear()}-${pad(last.getMonth() + 1)}`;
  const today = now.getDate();
  const all = cumulative(spendPerDay(state.transactions, key));
  const prev = cumulative(spendPerDay(state.transactions, prevKey));
  const bills = trackedBills(state, now);
  const keys = new Set(bills.map((b) => b.key));
  const unpaid = bills.filter((b) => !b.paid).reduce((s, b) => s + b.amount, 0);
  const everyday = state.transactions
    .filter((t) => t.type === "out" && t.date.startsWith(key) && !keys.has(billKey(t)))
    .reduce((s, t) => s + t.amount, 0);
  const days = daysInMonth(key);
  const end = all[today] + unpaid + (everyday / today) * (days - today);
  return { now: all.slice(0, today + 1), prev, today, days, end, max: Math.max(end, prev[prev.length - 1], 1) };
}

/** Lembar uang yang membentuk sebuah nominal. Lebih dari lima lembar digabung per pecahan. */
export function banknotes(amount: number): { value: number; count: number }[] {
  let left = Math.floor(amount / 1000);
  const units = left < 20 ? [10, 5, 2, 1] : [100, 50, 20, 10, 5];
  const out: { value: number; count: number }[] = [];
  for (const u of units) {
    const count = Math.floor(left / u);
    if (count) out.push({ value: u * 1000, count });
    left -= count * u;
  }
  const total = out.reduce((s, n) => s + n.count, 0);
  return total <= 5 ? out.flatMap((n) => Array.from({ length: n.count }, () => ({ value: n.value, count: 1 }))) : out;
}

/** Bentuk punggung bukit dari belanja harian: dihaluskan, 0 sampai 1. */
export function ridge(days: number[]): number[] {
  const s = Math.max(1.1, days.length / 26);
  const soft = days.map((_, i) => {
    let w = 0;
    let t = 0;
    for (let j = -4; j <= 4; j++) {
      const v = days[Math.max(0, Math.min(days.length - 1, i + j))];
      const g = Math.exp((-j * j) / (2 * s * s));
      w += g;
      t += g * Math.sqrt(v);
    }
    return t / w;
  });
  const max = Math.max(1, ...soft);
  return soft.map((v) => v / max);
}

export type Rgb = [number, number, number];
export const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as Rgb;
const luminance = (c: Rgb) =>
  c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const INK: Rgb = [7, 20, 33];

/** Warna bukit dari yang terjauh (0, pucat) ke terdekat (1, biru dalam), dan warna teks yang terbaca di atasnya. */
export function ridgeTone(k: number): { fill: Rgb; ink: string } {
  let fill = k < 0.55 ? mix([226, 235, 253], [116, 180, 242], k / 0.55) : mix([116, 180, 242], [36, 99, 184], (k - 0.55) / 0.45);
  // Putih hanya di biru yang benar-benar dalam: gradiennya memudar ke bawah.
  if (contrast(fill, [255, 255, 255]) > 5.8) return { fill, ink: "#fff" };
  // Di biru tengah tidak ada warna teks yang cukup terbaca, jadi bukitnya yang dicerahkan.
  while (contrast(fill, INK) < 5) fill = mix(fill, [255, 255, 255], 0.05);
  return { fill, ink: "#071421" };
}

export type SkyTime = "dawn" | "day" | "dusk" | "night";
export function skyTime(hour: number): SkyTime {
  return hour < 5 || hour >= 19 ? "night" : hour < 10 ? "dawn" : hour < 16 ? "day" : "dusk";
}

/** Kurva pegas sebagai `linear()`, supaya tetap dijalankan oleh compositor. */
function spring(damping: number, freq: number, fallback: string): string {
  if (typeof CSS === "undefined" || !CSS.supports("transition-timing-function", "linear(0,1)")) return fallback;
  const q = freq * Math.sqrt(Math.max(1e-4, 1 - damping * damping));
  const stops = Array.from({ length: 37 }, (_, i) => {
    if (i === 36) return 1;
    const t = i / 36;
    return +(1 - Math.exp(-damping * freq * t) * (Math.cos(q * t) + ((damping * freq) / q) * Math.sin(q * t))).toFixed(4);
  });
  return `linear(${stops})`;
}
/** Pegas tenang untuk layar dan lembar. */
export const SPRING = spring(0.98, 9.5, "cubic-bezier(.32,.72,0,1)");
/** Pegas yang sedikit memantul, hanya untuk pill navigasi. */
export const BOUNCE = spring(0.74, 10, "cubic-bezier(.3,1.35,.6,1)");
