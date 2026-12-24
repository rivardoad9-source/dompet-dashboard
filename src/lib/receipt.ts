/**
 * Membaca struk dari baris teks hasil OCR: total, tanggal, dan nama toko.
 *
 * OCR di ponsel sering salah satu dua huruf, jadi totalnya tidak dipercaya
 * begitu saja. Hasilnya hanya disebut yakin kalau ada bukti kedua di struk yang
 * sama: tunai dikurangi kembalian, jumlah barang, atau angka yang sama muncul
 * lagi. Selain itu pengguna diminta memeriksa.
 */
export interface OcrLine {
  text: string;
  /** 0 sampai 100. */
  confidence: number;
}

export interface OcrWord extends OcrLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrRow extends OcrWord {
  words: OcrWord[];
}

function tiltOf(words: OcrWord[], usual: number): number {
  // Kemiringan yang benar membuat kata-kata menumpuk di sesedikit mungkin baris.
  let best = 0;
  let score = -1;
  for (let k = 0; k <= 48; k++) {
    const slope = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.004;
    const bins = new Map<number, number>();
    for (const w of words) {
      const at = Math.round(((w.y0 + w.y1) / 2 - (slope * (w.x0 + w.x1)) / 2) / (usual * 0.4 || 1));
      bins.set(at, (bins.get(at) ?? 0) + (w.x1 - w.x0));
    }
    let n = 0;
    for (const [at, v] of bins) n += v * v + v * (bins.get(at + 1) ?? 0);
    if (n > score * 1.002) {
      score = n;
      best = slope;
    }
  }
  return best;
}

/**
 * Menyusun kata menjadi baris menurut letaknya.
 *
 * OCR menganggap kolom harga di kanan sebagai paragraf terpisah, padahal yang
 * dibutuhkan justru pasangannya: "TOTAL" di kiri dengan angkanya di kanan.
 * Setiap kata disambung ke tetangga kirinya yang setinggi, setelah kemiringan
 * seluruh struk diperhitungkan.
 */
export function rowsOf(words: OcrWord[]): OcrRow[] {
  const mid = (w: OcrWord) => (w.y0 + w.y1) / 2;
  const tall = (w: OcrWord) => w.y1 - w.y0;
  const heights = words.map(tall).sort((a, b) => a - b);
  const usual = heights[heights.length >> 1] ?? 0;
  const slope = tiltOf(words, usual);
  const rows: OcrWord[][] = [];
  for (const w of [...words].sort((a, b) => a.x0 - b.x0)) {
    if (!w.text.trim() || tall(w) > usual * 3) continue;
    let best: OcrWord[] | null = null;
    let near = Infinity;
    for (const row of rows) {
      const z = row[row.length - 1];
      if (w.x0 < z.x1 - usual * 0.6) continue;
      const gap = Math.abs(mid(w) - (mid(z) + slope * ((w.x0 + w.x1 - z.x0 - z.x1) / 2)));
      if (gap < usual * 0.62 && gap < near) {
        near = gap;
        best = row;
      }
    }
    if (best) best.push(w);
    else rows.push([w]);
  }
  return rows
    .map((row) => ({
      text: row.map((w) => w.text.trim()).join(" "),
      confidence: row.reduce((n, w) => n + w.confidence, 0) / row.length,
      x0: row[0].x0,
      x1: Math.max(...row.map((w) => w.x1)),
      y0: Math.min(...row.map((w) => w.y0)),
      y1: Math.max(...row.map((w) => w.y1)),
      words: row,
    }))
    .sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1);
}

export interface Receipt {
  total: number | null;
  /** Ada bukti kedua yang cocok. */
  sure: boolean;
  /** Baris tempat total ditemukan, untuk ditunjukkan ke pengguna. */
  line: number | null;
  date: string | null;
  shop: string;
}

/** Kata yang salah satu hurufnya terbaca keliru tetap dikenali: "T0TAL", "TOTAI". */
function near(word: string, target: string): boolean {
  if (word === target) return true;
  if (Math.abs(word.length - target.length) > 1 || target.length < 5) return false;
  let i = 0;
  let j = 0;
  let miss = 0;
  while (i < word.length && j < target.length) {
    if (word[i] === target[j]) {
      i++;
      j++;
      continue;
    }
    if (++miss > 1) return false;
    if (word.length > target.length) i++;
    else if (word.length < target.length) j++;
    else {
      i++;
      j++;
    }
  }
  return miss + (word.length - i) + (target.length - j) <= 1;
}

const wordsOf = (line: string) =>
  line
    .toLowerCase()
    .replace(/([a-z])0/g, "$1o")
    .replace(/0([a-z])/g, "o$1")
    .replace(/([a-z])1/g, "$1l")
    .split(/[^a-z]+/)
    .filter(Boolean);
const has = (words: string[], ...targets: string[]) => words.some((w) => targets.some((t) => near(w, t)));

/** Nominal rupiah di sebuah baris. Huruf yang mirip angka diperbaiki hanya di dalam deretan angka. */
export function moneyIn(line: string): number[] {
  const out: number[] = [];
  // "127. 000" dan "127 .000": spasi tersesat di sekitar pemisah ribuan.
  const s = line.replace(/(\d)\s*([.,])\s+(\d{3})(?!\d)/g, "$1$2$3").replace(/(\d)\s+([.,])(\d{3})(?!\d)/g, "$1$2$3");
  for (const m of s.matchAll(/(-?)\s*(?:rp\.?\s*)?([\dOoSlIB][\dOoSlIB.,]*)/gi)) {
    const start = m.index + m[0].length - m[2].length;
    if (/[a-z]/i.test(s[start - 1] ?? "") && !/rp$/i.test(s.slice(0, start))) continue;
    // ".900" adalah ekor dari angka yang terpotong, bukan 900 rupiah.
    if (/\d\s*[.,]\s*$/.test(s.slice(0, start)) || /^\s*[.,]\d/.test(s.slice(start + m[2].length))) continue;
    if (/[a-z%/:]/i.test(s[start + m[2].length] ?? "")) continue;
    let t = m[2].replace(/[.,]+$/, "");
    if (!/\d/.test(t) || t.replace(/\D/g, "").length < t.replace(/[.,]/g, "").length / 3) continue;
    t = t.replace(/o/gi, "0").replace(/[li]/gi, "1").replace(/s/gi, "5").replace(/b/gi, "8");
    t = t.replace(/([.,]\d{3})[.,]\d{2}$/, "$1");
    if (/[.,]/.test(t) && !/^\d{1,3}(?:[.,]\d{3})+$/.test(t)) continue;
    const n = Number(t.replace(/[.,]/g, ""));
    if (m[1] || n < 100 || n > 999_999_999) continue;
    // Tanpa pemisah ribuan hanya diterima yang bulat: "2026" atau nomor telepon bukan harga.
    if (!/[.,]/.test(t) && (n % 100 || t.length > 8 || /^0/.test(t))) continue;
    out.push(n);
  }
  return out;
}

const MONTHS = ["jan", "feb", "mar", "apr", "mei|may", "jun", "jul", "agu|aug|ags", "sep", "okt|oct", "nov", "des|dec"];

export function dateIn(line: string, today: string): string | null {
  const ok = (y: number, m: number, d: number) => {
    const iso = `${y < 100 ? 2000 + y : y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const back = new Date(`${iso}T12:00:00`);
    if (m < 1 || m > 12 || back.getDate() !== d) return null;
    // Struk masa depan atau lebih dari setahun lalu hampir pasti salah baca.
    const age = (new Date(`${today}T12:00:00`).getTime() - back.getTime()) / 86_400_000;
    return age >= 0 && age <= 366 ? iso : null;
  };
  let m = /(?:^|\D)(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(20\d{2}|\d{2})(?!\d)/.exec(line);
  if (m) return ok(+m[3], +m[2], +m[1]);
  m = /(?:^|\D)(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/.exec(line);
  if (m) return ok(+m[1], +m[2], +m[3]);
  m = /(?:^|\D)(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s-]+(20\d{2}|\d{2})(?!\d)/i.exec(line);
  if (m) {
    const at = MONTHS.findIndex((names) => names.split("|").includes(m![2].toLowerCase()));
    if (at >= 0) return ok(+m[3], at + 1, +m[1]);
  }
  return null;
}

const NOT_A_SHOP = /\b(?:jl|jln|jalan|telp|tlp|phone|npwp|kasir|tanggal|tgl|struk|nota|receipt|invoice|no|order|meja|www|http|wa)\b|@|\d{5,}|\d{2}[/:.-]\d{2}/i;

function shopIn(lines: OcrLine[]): string {
  for (const { text, confidence } of lines.slice(0, 6)) {
    if (/^\W*spbu\b/i.test(text)) return "SPBU";
    const s = text.replace(/[^\p{L}\d&'. -]/gu, " ").replace(/\s+/g, " ").trim();
    const letters = s.replace(/[^\p{L}]/gu, "").length;
    if (letters < 4 || letters < s.length * 0.5 || confidence < 45 || NOT_A_SHOP.test(s) || moneyIn(s).length) continue;
    return s
      .toLowerCase()
      .replace(/(^|[\s.&-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
      .slice(0, 40);
  }
  return "";
}

export function readReceipt(lines: OcrLine[], today: string): Receipt {
  let cash: number | null = null;
  let change: number | null = null;
  const totals: Array<{ value: number; line: number; rank: number }> = [];
  const items: number[] = [];
  const seen = new Map<number, number>();
  let past = false;

  lines.forEach(({ text }, i) => {
    const words = wordsOf(text);
    const money = moneyIn(text);
    const last = money.at(-1);
    for (const n of new Set(money)) seen.set(n, (seen.get(n) ?? 0) + 1);

    if (has(words, "kembali", "kembalian", "change")) {
      change ??= last ?? null;
      past = true;
      return;
    }
    const isTotal = has(words, "total", "jumlah", "tagihan", "amount") || words.some((w) => w === "grandtotal");
    if (!isTotal && has(words, "tunai", "cash", "bayar", "dibayar", "payment")) {
      cash ??= last ?? null;
      past = true;
      return;
    }
    if (isTotal && !has(words, "subtotal", "diskon", "discount", "hemat", "pajak", "potongan", "items") && !words.some((w) => /^(?:sub|item|qty|ppn|tax|disc|pcs|poin|point)$/.test(w))) {
      // Nominalnya kadang terbaca sebagai baris tersendiri di bawahnya.
      const next = last === undefined ? moneyIn(lines[i + 1]?.text ?? "") : [];
      const value = last ?? (next.length === 1 ? next[0] : undefined);
      if (value !== undefined) {
        const rank = has(words, "grand", "bayar", "dibayar", "tagihan") || words.includes("grandtotal") ? 3 : has(words, "total") ? 2 : 1;
        totals.push({ value, line: last === undefined ? i + 1 : i, rank });
      }
      past = true;
      return;
    }
    if (has(words, "subtotal") || words.includes("sub")) past = true;
    // "Harga jual" dan sejenisnya bukan barang.
    if (!past && last !== undefined && !has(words, "harga")) items.push(last);
  });

  const paid = cash !== null && change !== null && cash > change ? cash - change : null;
  const sum = items.reduce((a, b) => a + b, 0);
  // Total rupiah hampir selalu bulat. Yang ekornya aneh (48.709) biasanya nol yang terbaca sembilan.
  const proof = (n: number) => n % 100 === 0 && (n === paid || (items.length > 1 && n === sum) || (seen.get(n) ?? 0) > 1);

  // Total yang terbukti menang atas urutan kata; di antara yang setara, yang paling bawah.
  const best = [...totals].sort((a, b) => Number(b.value === paid) - Number(a.value === paid) || b.rank - a.rank || b.line - a.line)[0];
  let total = best?.value ?? null;
  let line = best?.line ?? null;
  let sure = best !== undefined && proof(best.value);
  if (!best && paid !== null) {
    total = paid;
    sure = items.length > 1 && sum === paid;
  } else if (!best) {
    // Tidak ada kata "total" yang terbaca: angka terbesar hanya usulan, tidak pernah dianggap yakin.
    const rest = [...seen.keys()].filter((n) => n !== cash && n !== change);
    if (rest.length) total = Math.max(...rest);
  }
  if (line === null && total !== null) {
    const at = lines.findIndex((l) => moneyIn(l.text).includes(total!));
    if (at >= 0) line = at;
  }

  const date = lines.reduce<string | null>((found, l) => found ?? dateIn(l.text, today), null);
  return { total, sure, line, date, shop: shopIn(lines) };
}

const KINDS: Array<[RegExp, string]> = [
  [/\b(?:apotek|apotik|farma|klinik|medika)/i, "kesehatan"],
  [/\b(?:spbu|pertamina|shell|bengkel|motor|parkir)/i, "transport"],
  [/\b(?:warung|resto|restoran|restaurant|rm|kopi|kafe|cafe|coffee|bakso|mie|ayam|sate|kedai|bakery|roti|kitchen|dapur)\b/i, "makanan"],
  [/(?:mart|maret|midi)\b|\b(?:toko|swalayan|supermarket|minimarket|market|grosir|store)\b/i, "belanja"],
];

/** Kategori dari jenis tokonya, kalau riwayat pengguna belum mengenalnya. */
export const kindOfShop = (shop: string): string => KINDS.find(([re]) => re.test(shop))?.[1] ?? "";
