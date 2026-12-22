import { categoriesOfType } from "./categories";
import type { Transaction, TxType } from "./types";

/**
 * Kategori dari catatan yang persis sama sebelumnya: "Gojek" bulan lalu
 * dicatat sebagai Transportasi, maka "gojek" hari ini juga.
 *
 * Sengaja hanya kecocokan persis. Tebakan yang meleset sama buruknya dengan
 * default yang salah, jadi tanpa kecocokan hasilnya null dan pengguna memilih.
 */
export function categoryFromNote(transactions: Transaction[], type: TxType, note: string): string | null {
  const key = note.trim().toLowerCase();
  if (!key) return null;
  let last: Transaction | null = null;
  for (const t of transactions) {
    if (t.type !== type || t.note.trim().toLowerCase() !== key) continue;
    if (!last || t.date > last.date || (t.date === last.date && t.createdAt > last.createdAt)) last = t;
  }
  // Kategori dari berkas impor bisa tidak dikenal; memilihnya berarti memilih yang tidak terlihat.
  const known = categoriesOfType(type).some((c) => c.id === last?.categoryId);
  return last && known ? last.categoryId : null;
}
