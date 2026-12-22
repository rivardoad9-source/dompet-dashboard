import { billKey, trackedBills } from "./bills";
import { contrast, mix, type Rgb } from "./horizon";
import type { AppState, Transaction } from "./types";

/**
 * Ke mana uang bulan ini pergi, sebagai lapisan air: kategori belanja harian
 * dari yang terbesar, lalu tagihan yang dilacak di dasar yang paling dalam. Tagihan
 * dipisah karena sulit diubah; yang bisa dikendalikan ada di atasnya.
 */
export interface Layer {
  /** Id kategori, `rest` untuk gabungan yang kecil, atau `bills`. */
  id: string;
  amount: number;
  /** Bagian dari seluruh pengeluaran bulan ini, 0 sampai 1. */
  share: number;
  items: Transaction[];
  /** Pengeluaran yang sama bulan lalu, sampai tanggal yang sama. */
  before: number;
}

const total = (xs: Transaction[]) => xs.reduce((s, t) => s + t.amount, 0);
const month = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function strata(state: Pick<AppState, "transactions" | "bills">, now = new Date()): Layer[] {
  const key = month(now);
  const prevKey = month(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const bills = new Set(trackedBills(state, now).map((b) => b.key));
  const idOf = (t: Transaction) => (bills.has(billKey(t)) ? "bills" : t.categoryId);

  const groups = new Map<string, Transaction[]>();
  const before = new Map<string, number>();
  for (const t of state.transactions) {
    if (t.type !== "out") continue;
    const id = idOf(t);
    if (t.date.startsWith(key)) groups.set(id, [...(groups.get(id) ?? []), t]);
    else if (t.date.startsWith(prevKey) && Number(t.date.slice(8)) <= now.getDate()) before.set(id, (before.get(id) ?? 0) + t.amount);
  }

  const rock = groups.get("bills");
  groups.delete("bills");
  const soil = [...groups].map(([id, items]) => ({ id, items, amount: total(items), before: before.get(id) ?? 0 })).sort((a, b) => b.amount - a.amount);
  // Lima lapisan atau lebih terlalu tipis untuk dibaca: sisakan tiga, gabungkan sisanya.
  // Kategori "Lainnya" selalu ikut digabung, supaya tidak ada dua lapisan bernama mirip.
  const main = soil.filter((l) => l.id !== "lainnya").slice(0, 3);
  const layers = soil.length > 4 ? [...main] : soil;
  if (soil.length > 4) {
    const small = soil.filter((l) => !main.includes(l));
    layers.push({
      id: "rest",
      items: small.flatMap((l) => l.items),
      amount: small.reduce((s, l) => s + l.amount, 0),
      before: small.reduce((s, l) => s + l.before, 0),
    });
  }
  if (rock) layers.push({ id: "bills", items: rock, amount: total(rock), before: before.get("bills") ?? 0 });
  const all = layers.reduce((s, l) => s + l.amount, 0) || 1;
  return layers.map((l) => ({ ...l, share: l.amount / all }));
}

const INK: Rgb = [7, 20, 33];

/** Warna lapisan ke-`i` dari `n` lapisan belanja; teksnya selalu terbaca. */
export function soilTone(i: number, n: number): Rgb {
  let fill = mix([222, 237, 252], [92, 156, 224], n < 2 ? 0.4 : i / (n - 1));
  while (contrast(fill, INK) < 5.2) fill = mix(fill, [255, 255, 255], 0.06);
  return fill;
}
export const SOIL_INK = "#071421";
export const ROCK: Rgb = [31, 79, 142];

/** Belanja di satu lapisan, digabung per nama, terbesar dulu. */
export function byName(items: Transaction[], nameOf: (t: Transaction) => string) {
  const map = new Map<string, { name: string; amount: number; count: number; sample: Transaction }>();
  for (const t of items) {
    const name = nameOf(t);
    const k = name.trim().toLowerCase();
    const g = map.get(k);
    if (g) {
      g.amount += t.amount;
      g.count++;
    } else map.set(k, { name, amount: t.amount, count: 1, sample: t });
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}
