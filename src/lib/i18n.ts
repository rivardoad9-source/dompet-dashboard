/**
 * Terjemahan — bahasa Inggris adalah bawaan, bahasa Indonesia pilihan.
 *
 * Teks sumber di kode tetap ditulis dalam bahasa Indonesia, dan teks itu
 * sekaligus menjadi kuncinya: `tr("Catat Transaksi")` mengembalikan
 * "Add Transaction" dalam bahasa Inggris dan teks aslinya dalam bahasa
 * Indonesia. Keuntungannya, kode tetap terbaca tanpa harus membuka kamus,
 * dan teks yang lupa diterjemahkan jatuh ke bahasa Indonesia yang benar —
 * bukan ke kunci kosong seperti `home.title`.
 *
 * Variabel ditulis `{nama}` dan diisi lewat argumen kedua.
 *
 * Modul ini sengaja tidak mengimpor apa pun dari aplikasi. Store memberi tahu
 * bahasa yang aktif lewat `setLang()` setiap kali state berubah, sehingga
 * fungsi di luar komponen (format tanggal, label kategori) bisa ikut
 * menerjemahkan tanpa membuat impor melingkar.
 */
import { EN } from "./i18n-en";

export type Lang = "en" | "id";

export const DEFAULT_LANG: Lang = "en";

let current: Lang = DEFAULT_LANG;

export function setLang(lang: Lang) {
  current = lang === "id" ? "id" : "en";
}

export function getLang(): Lang {
  return current;
}

export type Vars = Record<string, string | number>;

function fill(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function translate(lang: Lang, text: string, vars?: Vars): string {
  const base = lang === "id" ? text : (EN[text] ?? text);
  return fill(base, vars);
}

/** Terjemahkan memakai bahasa yang sedang aktif. Aman dipanggil di luar komponen. */
export function tr(text: string, vars?: Vars): string {
  return translate(current, text, vars);
}

/** Locale untuk `Intl` dan `toLocaleString`. Angka rupiah tetap bergaya Indonesia. */
export function dateLocale(): string {
  return current === "id" ? "id-ID" : "en-GB";
}
