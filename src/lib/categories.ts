import {
  Banknote,
  Bus,
  Clapperboard,
  Gift,
  GraduationCap,
  HeartPulse,
  Laptop,
  MoreHorizontal,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { getLang, tr, translate } from "./i18n";
import type { TxType } from "./types";

export interface Category {
  id: string;
  label: string;
  type: TxType;
  icon: LucideIcon;
  /** CSS custom property holding this category's chart colour. */
  colorVar: string;
}

/**
 * Label ditulis dalam bahasa Indonesia lalu diterjemahkan setiap kali dibaca,
 * jadi mengganti bahasa di Pengaturan langsung mengganti semua nama kategori
 * tanpa menyentuh data tersimpan (yang hanya menyimpan `id`).
 */
function def(c: Category): Category {
  const { label, ...rest } = c;
  const out = Object.defineProperty(rest, "label", {
    get: () => tr(label),
    enumerable: true,
  }) as Category;
  SOURCE.set(out.id + ":" + out.type, label);
  return out;
}

const SOURCE = new Map<string, string>();

/** Nama kategori dalam semua bahasa — untuk mencocokkan teks dari file impor. */
export function categoryNames(c: Category): string[] {
  const src = SOURCE.get(c.id + ":" + c.type) ?? c.label;
  return [translate("id", src), translate("en", src)];
}

/**
 * Add a category by appending to this array — every chart, filter, picker and
 * budget row reads from it. See CUSTOMIZATION.md.
 */
export const CATEGORIES: Category[] = [
  // ---- Pengeluaran ----
  def({ id: "makanan", label: "Makanan & Minum", type: "out", icon: Utensils, colorVar: "--cat-1" }),
  def({ id: "transport", label: "Transportasi", type: "out", icon: Bus, colorVar: "--cat-2" }),
  def({ id: "tagihan", label: "Tagihan & Utilitas", type: "out", icon: Receipt, colorVar: "--cat-3" }),
  def({ id: "hiburan", label: "Hiburan", type: "out", icon: Clapperboard, colorVar: "--cat-4" }),
  def({ id: "belanja", label: "Belanja", type: "out", icon: ShoppingBag, colorVar: "--cat-5" }),
  def({ id: "kesehatan", label: "Kesehatan", type: "out", icon: HeartPulse, colorVar: "--cat-6" }),
  def({ id: "pendidikan", label: "Pendidikan", type: "out", icon: GraduationCap, colorVar: "--cat-7" }),
  def({ id: "lainnya", label: "Lainnya", type: "out", icon: MoreHorizontal, colorVar: "--cat-8" }),

  // ---- Pemasukan ----
  def({ id: "gaji", label: "Gaji", type: "in", icon: Banknote, colorVar: "--cat-3" }),
  def({ id: "freelance", label: "Freelance", type: "in", icon: Laptop, colorVar: "--cat-4" }),
  def({ id: "bonus", label: "Bonus & THR", type: "in", icon: TrendingUp, colorVar: "--cat-6" }),
  def({ id: "hadiah", label: "Hadiah", type: "in", icon: Gift, colorVar: "--cat-5" }),
  def({ id: "lain-masuk", label: "Lainnya", type: "in", icon: MoreHorizontal, colorVar: "--cat-8" }),
];

const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

const FALLBACK: Category = def({
  id: "lainnya",
  label: "Lainnya",
  type: "out",
  icon: MoreHorizontal,
  colorVar: "--cat-8",
});

export function getCategory(id: string): Category {
  return BY_ID.get(id) ?? FALLBACK;
}

export function categoriesOfType(type: TxType): Category[] {
  return CATEGORIES.filter((c) => c.type === type);
}

export const EXPENSE_CATEGORIES = categoriesOfType("out");
export const INCOME_CATEGORIES = categoriesOfType("in");


const SHORT: Record<string, [en: string, id: string]> = {
  makanan: ["Food", "Makan"],
  transport: ["Transport", "Transport"],
  tagihan: ["Bills", "Tagihan"],
  hiburan: ["Fun", "Hiburan"],
  belanja: ["Shopping", "Belanja"],
  kesehatan: ["Health", "Kesehatan"],
  pendidikan: ["Study", "Pendidikan"],
  lainnya: ["Other", "Lainnya"],
  gaji: ["Salary", "Gaji"],
  freelance: ["Project", "Proyek"],
  bonus: ["Bonus", "Bonus"],
  hadiah: ["Gift", "Hadiah"],
  "lain-masuk": ["Other", "Lainnya"],
};

/** Nama satu kata, untuk tempat yang sempit seperti petak kategori di lembar catat. */
export function shortLabel(id: string): string {
  const pair = SHORT[id];
  return pair ? pair[getLang() === "id" ? 1 : 0] : getCategory(id).label;
}
