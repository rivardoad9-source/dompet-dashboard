import { categoriesOfType } from "./categories";
import { clampAmount, shiftDay } from "./format";
import { guessCategory } from "./guess";
import type { Transaction, TxType } from "./types";

/**
 * Membaca kalimat sehari-hari menjadi beberapa catatan:
 * "nasi padang 25 ribu, gojek 14rb, kemarin bensin 50k".
 *
 * Semuanya aturan sederhana yang berjalan di perangkat. Hasilnya selalu
 * ditunjukkan dulu untuk diperiksa, tidak pernah langsung disimpan.
 */
export interface Said {
  type: TxType;
  amount: number;
  note: string;
  date: string;
  /** Kosong kalau tidak ada petunjuk. Pengguna yang memilih. */
  categoryId: string;
}

/** Potongan teks yang terbaca sebagai nominal, untuk disorot di layar. */
export interface AmountSpan {
  start: number;
  end: number;
  value: number;
}

const DIGIT: Record<string, number> = { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9 };
const ONES = Object.keys(DIGIT).join("|");
/** "dua puluh lima ribu", "seratus ribu", "sejuta": dikte sering menulis angka sebagai kata. */
const SPELLED = `(?:(?:${ONES}|sepuluh|sebelas|seratus|puluh|belas|ratus)\\s+)+(?:ribu|rebu|(?:setengah\\s+)?juta)|seribu|sejuta|setengah\\s+juta|goceng|ceban|noban|gocap`;
const UNIT = "juta|jt|million|ratus\\s+ribu|ribu|rebu|rb|k|thousand";
const amountPattern = () => new RegExp(`(?:(?:rp|idr)\\.?\\s*)?(\\d{1,3}(?:[.,]\\d{3})+|\\d+(?:[.,]\\d+)?)(?:\\s*(${UNIT}))?(?![\\w])(?:\\s*(rupiahs?|perak)\\b)?|\\b(${SPELLED})\\b(?:\\s*rupiah\\b)?`, "gi");
const COUNTED = /^\s*(?:gelas|porsi|buah|pcs|kg|gr|gram|x|botol|bungkus|liter|orang|hari|kali|lembar|jam|cups?|bottles?|days?|people|hours?)\b/i;

const SLANG: Record<string, number> = { goceng: 5000, ceban: 10_000, noban: 20_000, gocap: 50_000 };

function spelledValue(text: string): number {
  let total = 0;
  let group = 0;
  for (const w of text.toLowerCase().split(/\s+/)) {
    if (w === "seribu") total += 1000;
    else if (w === "sejuta") total += 1_000_000;
    else if (w in SLANG) total += SLANG[w];
    // "satu setengah juta", "setengah juta"
    else if (w === "setengah") total += 500_000;
    else if (w === "sepuluh") group += 10;
    else if (w === "sebelas") group += 11;
    else if (w === "seratus") group += 100;
    else if (w === "puluh") group += (group % 10) * 9;
    else if (w === "belas") group += 10;
    else if (w === "ratus") group += (group % 10) * 99;
    else if (w === "ribu" || w === "rebu") {
      total += group * 1000;
      group = 0;
    } else if (w === "juta") {
      total += group * 1_000_000;
      group = 0;
    } else group += DIGIT[w] ?? 0;
  }
  return total;
}

export function amountSpans(text: string): AmountSpan[] {
  type Found = AmountSpan & { bare: boolean; million: boolean };
  const found: Found[] = [];
  for (const m of text.matchAll(amountPattern())) {
    const start = m.index;
    // Angka yang menempel di huruf ("B12") bukan nominal.
    if (start > 0 && /[\p{L}\d]/u.test(text[start - 1])) continue;
    let value: number;
    let bare = false;
    let million = false;
    if (m[4]) {
      value = spelledValue(m[4]);
      million = /juta$/i.test(m[4]);
    } else {
      const unit = (m[2] ?? "").toLowerCase();
      const grouped = /^\d{1,3}(?:[.,]\d{3})+$/.test(m[1]);
      const n = parseFloat(m[1].replace(",", "."));
      million = /^(?:juta|jt|million)$/.test(unit);
      if (million) value = n * 1_000_000;
      else if (unit.startsWith("ratus")) value = n * 100_000;
      else if (unit) value = n * 1000;
      else if (grouped) value = Number(m[1].replace(/[.,]/g, ""));
      else if (m[3]) value = n;
      else {
        // "kopi 18" berarti 18 ribu: tidak ada belanja seharga 18 rupiah.
        value = n < 1000 ? n * 1000 : n;
        bare = n < 1000 && !/^(?:rp|idr)/i.test(m[0]);
      }
    }
    value = clampAmount(Math.round(value));
    if (value > 0) found.push({ start, end: start + m[0].length, value, bare, million });
  }

  const out: AmountSpan[] = [];
  for (let i = 0; i < found.length; i++) {
    const a = found[i];
    const next = found[i + 1];
    const after = text.slice(a.end, next ? next.start : text.length);
    // Jumlah barang dan jam ("2 gelas", "jam 7") bukan nominal.
    if (a.bare && (COUNTED.test(after) || (next && !next.bare && !SPLIT.test(after)))) continue;
    // "1 juta 500 ribu" satu nominal, bukan dua.
    if (a.million && next && !next.million && !next.bare && next.value < 1_000_000 && /^\s*$/.test(after)) {
      out.push({ start: a.start, end: next.end, value: clampAmount(a.value + next.value) });
      i++;
      continue;
    }
    out.push({ start: a.start, end: a.end, value: a.value });
  }
  return out;
}

const SPLIT = /[,;\n]|\.(?=\s|$)|\s(?:dan|and|terus|trus|lalu|sama|plus|then)(?=\s)/i;
const WHEN = /\b(?:(\d+|dua|tiga)\s*(?:hari|days?)\s*(?:yang\s+|yg\s+)?(?:lalu|ago)|kemarin\s+lusa|kemarin|kemaren|yesterday|hari\s+ini|today|tadi)\b/gi;
const LEAD = /^(?:[\s,.;:-]+|(?:dan|and|then|terus|trus|lalu|sama|plus|beli|bayar|buat|for|i|bought|paid|spent|tadi|di|on|the|a|saya|gw|gue|aku|abis|habis|dapet|dapat|terima|received|got|makan(?=\s+(?!siang|malam|pagi|bareng|sama|di|jam)\S))(?=\s|$))+/i;
const TAIL = /(?:[\s,.;:-]+|(?:^|\s)(?:seharga|harganya|for|costs?|sebesar|itu|was|is|of|dari|dan|and|habis|abis|kena|rp|idr))+$/i;
const INCOME = /\b(?:gajian|gaji|dapet|dapat|terima|received|salary|bonus|thr|refund|cashback|jual|sold)\b/i;
const SPENDING = /\b(?:beli|bayar|paid|bought|spent)\b/i;
const INCOME_CATEGORY: Array<[RegExp, string]> = [
  [/\b(?:gaji|gajian|salary)\b/i, "gaji"],
  [/\b(?:bonus|thr)\b/i, "bonus"],
  [/\b(?:hadiah|kado|gift|angpao)\b/i, "hadiah"],
  [/\b(?:proyek|project|freelance|klien|client|invoice)\b/i, "freelance"],
];

function tidy(text: string): string {
  const s = text.replace(/\s+/g, " ").trim().replace(LEAD, "").replace(TAIL, "").trim().slice(0, 80);
  return s ? s[0].toUpperCase() + s.slice(1) : "";
}

function dateOf(word: RegExpMatchArray, today: string): string {
  const w = word[0].toLowerCase();
  if (word[1]) return shiftDay(today, -Math.min(366, DIGIT[word[1].toLowerCase()] ?? Number(word[1])));
  if (/lusa/.test(w)) return shiftDay(today, -2);
  return /^(?:kemar|yest)/.test(w) ? shiftDay(today, -1) : today;
}

export function categoryFor(type: TxType, note: string, amount: number, transactions: Transaction[], now = new Date()): string {
  const hint = type === "in" ? INCOME_CATEGORY.find(([re]) => re.test(note))?.[1] : undefined;
  const id = hint ?? guessCategory(transactions, { type, amount, note }, now) ?? "";
  return categoriesOfType(type).some((c) => c.id === id) ? id : "";
}

export function parseSaid(text: string, today: string, transactions: Transaction[] = [], now = new Date()): Said[] {
  /*
   * Keterangan hari dikosongkan dulu dengan spasi: "2 hari lalu" berisi angka
   * dan kata "lalu" yang sama-sama akan salah terbaca. Panjang teksnya tetap,
   * jadi letak setiap nominal tidak bergeser.
   */
  const when = [...text.matchAll(WHEN)].map((m) => ({ at: m.index, date: dateOf(m, today) }));
  const src = text.replace(WHEN, (m) => " ".repeat(m.length));
  const spans = amountSpans(src);
  if (!spans.length) return [];

  /* Batas anak kalimat, di luar nominal ("1,5 juta" tidak terpotong). */
  const cuts: number[] = [];
  for (const m of src.matchAll(new RegExp(SPLIT.source, "gi"))) {
    if (!spans.some((s) => m.index >= s.start && m.index < s.end)) cuts.push(m.index);
  }
  const bounds = [0, ...cuts, src.length];

  /* Anak kalimat tanpa nominal disambung ke berikutnya: "nasi dan ayam 25rb". */
  const clauses: Array<{ start: number; end: number; spans: AmountSpan[] }> = [];
  let from = 0;
  for (let i = 1; i < bounds.length; i++) {
    const inside = spans.filter((s) => s.start >= from && s.start < bounds[i]);
    if (!inside.length) continue;
    clauses.push({ start: from, end: bounds[i], spans: inside });
    from = bounds[i];
  }
  clauses[clauses.length - 1].end = src.length;

  const out: Said[] = [];
  let day = today;
  for (const c of clauses) {
    const leading = !tidy(src.slice(c.start, c.spans[0].start));
    c.spans.forEach((s, i) => {
      const only = c.spans.length === 1;
      const prev = i ? c.spans[i - 1].end : c.start;
      const next = i + 1 < c.spans.length ? c.spans[i + 1].start : c.end;
      const raw = only ? `${src.slice(c.start, s.start)} ${src.slice(s.end, c.end)}` : leading ? src.slice(s.end, next) : src.slice(prev, s.start);

      // Hari yang disebut sebelum nominal berlaku juga untuk catatan sesudahnya.
      const before = when.filter((w) => w.at >= prev && w.at < s.start).at(-1);
      if (before) day = before.date;
      const after = when.find((w) => w.at >= s.end && w.at < (only || i + 1 === c.spans.length ? c.end : s.end));

      const type: TxType = INCOME.test(raw) && !SPENDING.test(raw) ? "in" : "out";
      const note = tidy(raw);
      out.push({ type, amount: s.value, note, date: after?.date ?? day, categoryId: categoryFor(type, note || raw, s.value, transactions, now) });
    });
  }
  return out;
}
