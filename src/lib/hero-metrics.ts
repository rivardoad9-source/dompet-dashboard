import { tr } from "./i18n";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { monthLabel } from "./format";
import type { HeroMetric } from "./types";

/**
 * Angka apa yang disorot di kartu utama Beranda.
 *
 * Saldo likuid bukan angka yang paling relevan untuk semua orang: yang sedang
 * menahan pengeluaran ingin melihat total keluar bulan ini, yang mengejar
 * surplus ingin melihat pemasukan dikurangi pengeluaran. Tabel ini yang
 * menentukan pilihannya.
 *
 * Tidak ada perhitungan baru di sini — seluruh angkanya sudah dihitung di
 * `stats.ts` dan cukup dibaca dari `HeroContext`. Menambah metrik berarti
 * menambah satu entri di bawah, tidak ada berkas lain yang perlu disentuh.
 */

/** Angka-angka yang sudah dihitung halaman Beranda, siap dibaca tabel ini. */
export interface HeroContext {
  /** Sepanjang waktu: pemasukan − pengeluaran − dana yang diparkir di tabungan. */
  balance: number;
  income: number;
  expense: number;
  net: number;
  budgetRemaining: number;
  budgetLimit: number;
}

export interface HeroStat {
  label: string;
  icon: LucideIcon;
  /** `month` mendapat sufiks bulan pada labelnya; `total` tidak. */
  scope: "total" | "month";
  value: (c: HeroContext) => number;
  /** Tampilkan tanda +/−. Hanya untuk angka yang wajar bernilai negatif. */
  signed?: boolean;
  /** Arah uang, untuk warna ikon kapsul di kartu saldo. */
  tone?: "in" | "out";
}

export interface HeroMetricDef extends HeroStat {
  id: HeroMetric;
  /** Kalimat penjelas di lembar pemilih. */
  hint: string;
  /**
   * Dua angka kecil di bawah angka besar.
   *
   * Ditulis eksplisit per metrik, bukan diturunkan otomatis, karena ada satu
   * aturan yang harus dijaga: pasangan tidak boleh memuat angka yang sedang
   * menjadi angka besar. Kartu yang menampilkan nominal sama dua kali terbaca
   * seperti bug.
   */
  companions: [HeroStat, HeroStat];
}

/* Dipakai berulang di beberapa metrik, jadi didefinisikan sekali. */
const MASUK: HeroStat = {
  tone: "in",
  get label() {
    return tr("Masuk");
  },
  icon: ArrowDownLeft,
  scope: "month",
  value: (c) => c.income,
};

const KELUAR: HeroStat = {
  tone: "out",
  get label() {
    return tr("Keluar");
  },
  icon: ArrowUpRight,
  scope: "month",
  value: (c) => c.expense,
};

const SISA: HeroStat = {
  get label() {
    return tr("Sisa");
  },
  icon: Scale,
  scope: "month",
  value: (c) => c.net,
  signed: true,
};

const REALISASI: HeroStat = {
  tone: "out",
  get label() {
    return tr("Realisasi");
  },
  icon: ArrowUpRight,
  scope: "month",
  value: (c) => c.expense,
};

const PLAFON: HeroStat = {
  get label() {
    return tr("Plafon");
  },
  icon: Wallet,
  scope: "month",
  value: (c) => c.budgetLimit,
};

export const HERO_METRICS: HeroMetricDef[] = [
  {
    id: "saldo",
    get label() {
    return tr("Saldo likuid");
  },
    icon: Wallet,
    scope: "total",
    get hint() {
    return tr("Seluruh pemasukan dikurangi pengeluaran dan dana yang sudah diparkir di target tabungan.");
  },
    value: (c) => c.balance,
    companions: [MASUK, KELUAR],
  },
  {
    id: "keluar",
    get label() {
    return tr("Keluar");
  },
    icon: ArrowUpRight,
    scope: "month",
    get hint() {
    return tr("Total pengeluaran pada bulan yang sedang dipilih.");
  },
    value: (c) => c.expense,
    companions: [MASUK, SISA],
  },
  {
    id: "masuk",
    get label() {
    return tr("Masuk");
  },
    icon: ArrowDownLeft,
    scope: "month",
    get hint() {
    return tr("Total pemasukan pada bulan yang sedang dipilih.");
  },
    value: (c) => c.income,
    companions: [KELUAR, SISA],
  },
  {
    id: "sisa",
    get label() {
    return tr("Sisa");
  },
    icon: Scale,
    scope: "month",
    signed: true,
    get hint() {
    return tr("Pemasukan dikurangi pengeluaran bulan ini — surplus kalau positif, defisit kalau negatif.");
  },
    value: (c) => c.net,
    companions: [MASUK, KELUAR],
  },
  {
    id: "anggaran",
    get label() {
    return tr("Sisa anggaran");
  },
    icon: ShieldCheck,
    scope: "month",
    // Tanpa `signed`: sisa anggaran yang positif adalah keadaan normal, jadi
    // tanda plus di depannya cuma derau. Kalau plafon terlampaui angkanya
    // negatif, dan `formatCompact` sudah menuliskan tanda minusnya sendiri.
    get hint() {
    return tr("Sisa plafon seluruh kategori bulan ini. Negatif berarti sudah lewat batas.");
  },
    value: (c) => c.budgetRemaining,
    companions: [REALISASI, PLAFON],
  },
];

const BY_ID = new Map(HERO_METRICS.map((m) => [m.id, m]));

/**
 * Selalu mengembalikan definisi yang bisa dipakai.
 *
 * Nilainya berasal dari pengaturan tersimpan milik pengguna, jadi bisa saja
 * menyebut metrik yang sudah dihapus dari tabel. Pola yang sama dipakai
 * `getCategory` di categories.ts — data lama tidak boleh membuat halaman gagal.
 */
export function getHeroMetric(id: HeroMetric): HeroMetricDef {
  return BY_ID.get(id) ?? HERO_METRICS[0];
}

/** Label lengkap, dengan sufiks bulan untuk metrik yang terikat bulan. */
export function heroLabel(stat: HeroStat, key: string): string {
  return stat.scope === "month" ? `${stat.label} · ${monthLabel(key, true)}` : stat.label;
}
