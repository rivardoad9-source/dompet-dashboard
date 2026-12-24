import { getCategory } from "../categories";
import { formatCompact, formatIDR, monthLabel, STATUS_META } from "../format";
import type { BudgetSummary, CategorySlice, MonthTotals } from "../stats";
import { tr } from "../i18n";

/**
 * Kartu rekap bulanan sebagai gambar PNG, digambar langsung ke canvas.
 *
 * Sengaja bukan tangkapan layar. Tangkapan layar membawa serta navigasi,
 * tombol, dan potongan kartu lain yang tidak relevan, lalu ukurannya mengikuti
 * layar perangkat. Kartu ini dirancang khusus untuk dibagikan: rasio potret
 * 4:5 yang pas di feed dan status WhatsApp, angka besar yang terbaca di
 * thumbnail, dan tanpa satu pun elemen antarmuka.
 *
 * Warnanya dibaca dari CSS custom property yang sedang aktif, jadi gambar ini
 * otomatis mengikuti tema Mono atau Midnight — dan ikut berubah kalau pembeli
 * mengganti warna brand, tanpa menyentuh file ini.
 */

const W = 1080;
const H = 1350;

function cssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/**
 * Warna untuk bidang gelap kartu ini.
 *
 * Kartu rekap selalu digambar di atas ground gelap, apa pun temanya — itu yang
 * membuat palet kategori dan aksen brand-nya terbaca. Tapi canvas menggambar
 * dari luar DOM, jadi ia tidak bisa ikut mewarisi pembalikan token yang dipakai
 * kartu-kartu di layar.
 *
 * Tema yang halamannya terang menyediakan `--panel-*` khusus untuk itu. Tema
 * yang memang sudah gelap seluruhnya tidak perlu, jadi pembacaannya jatuh ke
 * token biasa dan tidak ada yang berubah untuk mereka.
 */
function panelVar(name: string, fallback: string): string {
  return cssVar(`--panel-${name}`, "") || cssVar(`--${name}`, fallback);
}

function fontStack(): string {
  if (typeof document === "undefined") return "sans-serif";
  return getComputedStyle(document.body).fontFamily || "sans-serif";
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export interface RecapInput {
  monthKey: string;
  summary: BudgetSummary;
  totals: MonthTotals;
  breakdown: CategorySlice[];
  name: string;
}

export async function buildRecapImage(input: RecapInput): Promise<Blob> {
  // Tanpa ini, teks pertama kadang tergambar dengan font cadangan.
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(tr("Canvas tidak didukung di browser ini."));

  const font = fontStack();
  const bg = panelVar("bg", "#1a1a1c");
  const surface = panelVar("surface", "#212124");
  const ink = panelVar("ink", "#f0f0ef");
  const inkMuted = panelVar("ink-muted", "#a6a6aa");
  const inkFaint = panelVar("ink-faint", "#909095");
  const line = panelVar("line", "#3a3a3e");
  const brand = cssVar("--brand", "#c2dc70");
  const heroFrom = cssVar("--hero-from", "#2a2a2e");
  const heroTo = cssVar("--hero-to", "#17171a");
  const heroInk = cssVar("--hero-ink", "#f4f4f3");
  const success = cssVar("--success", "#4ade80");
  const statusColor = cssVar(STATUS_META[input.summary.status].colorVar, brand);

  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    weight: number,
    color: string,
    align: CanvasTextAlign = "left",
  ) => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(value, x, y);
  };

  /* ---- Latar ---- */
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  /* ---- Kepala bergradasi ---- */
  const grad = ctx.createLinearGradient(0, 0, W, 420);
  grad.addColorStop(0, heroFrom);
  grad.addColorStop(1, heroTo);
  ctx.fillStyle = grad;
  roundRect(ctx, 64, 64, W - 128, 356, 44);
  ctx.fill();

  text("REKAP BULANAN", 112, 148, 26, 800, heroInk);
  ctx.globalAlpha = 0.7;
  text(monthLabel(input.monthKey).toUpperCase(), 112, 190, 26, 600, heroInk);
  ctx.globalAlpha = 1;

  text("Total pengeluaran", 112, 268, 30, 600, heroInk);
  ctx.globalAlpha = 0.85;
  ctx.globalAlpha = 1;
  text(formatIDR(input.summary.spentAll), 112, 344, 76, 800, heroInk);

  ctx.globalAlpha = 0.75;
  text(
    `${tr("Masuk")} ${formatCompact(input.totals.income)}   ·   ${tr("Sisa")} ${formatCompact(input.totals.net)}`,
    112,
    390,
    26,
    600,
    heroInk,
  );
  ctx.globalAlpha = 1;

  /* ---- Ring anggaran ---- */
  const cx = W / 2;
  const cy = 640;
  const radius = 130;
  const thickness = 34;

  ctx.lineCap = "butt";
  ctx.lineWidth = thickness;
  ctx.strokeStyle = panelVar("surface-3", "#37373b");
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  const denominator = Math.max(input.summary.limit, input.summary.spent);
  if (denominator > 0) {
    let start = -Math.PI / 2;
    for (const row of input.summary.rows.filter((r) => r.spent > 0)) {
      const sweep = (row.spent / denominator) * Math.PI * 2;
      ctx.strokeStyle = cssVar(row.colorVar, brand);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, start + sweep - 0.02);
      ctx.stroke();
      start += sweep;
    }
  }

  const pct = Math.round(input.summary.pct);
  text("TERPAKAI", cx, cy - 26, 24, 700, inkMuted, "center");
  text(`${pct}%`, cx, cy + 44, 84, 800, ink, "center");
  text(STATUS_META[input.summary.status].label, cx, cy + 84, 26, 700, statusColor, "center");

  /* ---- Kategori teratas ---- */
  const ROW_H = 92;
  const CARD_H = 80;
  const top = input.breakdown.slice(0, 4);

  let y = 800;
  text("PENGELUARAN TERBESAR", 96, y, 24, 800, inkFaint);
  y += 46;

  for (const slice of top) {
    ctx.fillStyle = surface;
    roundRect(ctx, 80, y - 4, W - 160, CARD_H, 22);
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = cssVar(slice.colorVar, brand);
    roundRect(ctx, 104, y + 22, 14, 32, 7);
    ctx.fill();

    text(getCategory(slice.categoryId).label, 140, y + 38, 30, 700, ink);
    text(tr("{v0}% dari total", { v0: Math.round(slice.share) }), 140, y + 65, 22, 500, inkFaint);
    text(formatIDR(slice.amount), W - 104, y + 50, 32, 800, ink, "right");

    y += ROW_H;
  }

  if (!top.length) {
    text("Belum ada pengeluaran bulan ini", W / 2, y + 40, 28, 600, inkFaint, "center");
    y += 90;
  }

  /* ---- Kaki ----
     Posisinya dihitung dari tempat baris terakhir benar-benar berhenti, lalu
     didorong ke dasar kanvas kalau masih ada ruang. Memakai angka tetap seperti
     `H - 132` membuat footer menimpa kartu keempat begitu daftarnya penuh. */
  const footerLine = Math.max(y + 24, H - 110);
  const footerText = footerLine + 52;

  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, footerLine);
  ctx.lineTo(W - 80, footerLine);
  ctx.stroke();

  text(input.name ? `ZWallet · ${input.name}` : "ZWallet", 96, footerText, 28, 800, brand);
  text(
    tr("{n} transaksi tercatat", { n: input.summary.rows.reduce((s, r) => s + r.txCount, 0) }),
    W - 96,
    footerText,
    24,
    600,
    input.totals.net >= 0 ? success : inkMuted,
    "right",
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error(tr("Gagal membuat gambar.")))),
      "image/png",
    );
  });
}
