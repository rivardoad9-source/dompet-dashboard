"use client";

/**
 * Menyiapkan foto untuk OCR: kecilkan, hitam-putihkan, dan hilangkan bayangan.
 *
 * Ambang hitam-putih dihitung per daerah, bukan satu untuk seluruh foto. Struk
 * hampir selalu difoto dengan bayangan tangan di sebagian sisi, dan satu ambang
 * akan menenggelamkan sisi yang gelap.
 */
const LONG_SIDE = 2000;

export async function prepare(file: Blob): Promise<{ clean: HTMLCanvasElement; photo: HTMLCanvasElement }> {
  const bitmap = await decode(file);
  const small = shrink(bitmap, 320);
  const box = paperIn(small);
  const angle = tiltOf(shrink(bitmap, 900, box));
  const [bw, bh] = [box.w * bitmap.width, box.h * bitmap.height];
  const scale = Math.min(2.5, LONG_SIDE / Math.max(bw, bh));
  // Kanvas dilebarkan supaya sudutnya tidak terpotong setelah diluruskan.
  const [cos, sin] = [Math.cos(angle), Math.abs(Math.sin(angle))];
  const w = Math.max(1, Math.round((bw * cos + bh * sin) * scale));
  const h = Math.max(1, Math.round((bh * cos + bw * sin) * scale));
  const photo = canvas(w, h);
  const ctx = context(photo);
  ctx.imageSmoothingQuality = "high";
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-angle);
  ctx.scale(scale, scale);
  ctx.drawImage(bitmap, -(box.x * bitmap.width + bw / 2), -(box.y * bitmap.height + bh / 2));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if ("close" in bitmap) bitmap.close();

  const image = ctx.getImageData(0, 0, w, h);
  const gray = grayOf(image);

  // Jumlah kumulatif: rata-rata daerah mana pun didapat dari empat angka.
  const W = w + 1;
  const sums = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sums[(y + 1) * W + x + 1] = sums[y * W + x + 1] + row;
    }
  }
  const r = Math.max(12, Math.round(w / 45));
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const mean = (sums[y1 * W + x1] - sums[y0 * W + x1] - sums[y1 * W + x0] + sums[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      // Bukan hitam-putih keras: tepi huruf yang halus membantu pembacanya.
      const v = Math.max(0, Math.min(255, 255 - (mean * 0.95 - gray[y * w + x]) * 5));
      const p = (y * w + x) * 4;
      image.data[p] = image.data[p + 1] = image.data[p + 2] = v;
    }
  }
  const clean = canvas(w, h);
  context(clean).putImageData(image, 0, 0);
  return { clean, photo };
}

type Box = { x: number; y: number; w: number; h: number };

function context(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas");
  return ctx;
}

function grayOf({ data }: ImageData): Uint8Array {
  const out = new Uint8Array(data.length / 4);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = (data[p] * 77 + data[p + 1] * 151 + data[p + 2] * 28) >> 8;
  return out;
}

function shrink(from: ImageBitmap | HTMLImageElement, longSide: number, box: Box = { x: 0, y: 0, w: 1, h: 1 }): ImageData {
  const [sw, sh] = [box.w * from.width, box.h * from.height];
  const k = Math.min(1, longSide / Math.max(sw, sh));
  const c = canvas(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)));
  const ctx = context(c);
  ctx.drawImage(from, box.x * from.width, box.y * from.height, sw, sh, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Letak kertas: bidang terang terbesar. Kalau tidak jelas (meja putih), seluruh foto dipakai. */
function paperIn(image: ImageData): Box {
  const all = { x: 0, y: 0, w: 1, h: 1 };
  const { width: w, height: h } = image;
  const gray = grayOf(image);
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  // Otsu: ambang yang paling memisahkan terang dan gelap.
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let [cut, best, dark, darkSum] = [128, -1, 0, 0];
  for (let v = 0; v < 256; v++) {
    dark += hist[v];
    darkSum += v * hist[v];
    if (!dark || dark === gray.length) continue;
    const gap = darkSum / dark - (sum - darkSum) / (gray.length - dark);
    const score = dark * (gray.length - dark) * gap * gap;
    if (score > best) [best, cut] = [score, v];
  }
  const mark = new Uint8Array(gray.length);
  const stack: number[] = [];
  let found: { n: number; x0: number; x1: number; y0: number; y1: number } | null = null;
  for (let i = 0; i < gray.length; i++) {
    if (mark[i] || gray[i] <= cut) continue;
    const blob = { n: 0, x0: w, x1: 0, y0: h, y1: 0 };
    mark[i] = 1;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      blob.n++;
      blob.x0 = Math.min(blob.x0, x);
      blob.x1 = Math.max(blob.x1, x);
      blob.y0 = Math.min(blob.y0, y);
      blob.y1 = Math.max(blob.y1, y);
      for (const [q, inside] of [[p - 1, x > 0], [p + 1, x < w - 1], [p - w, y > 0], [p + w, y < h - 1]] as const) {
        if (inside && !mark[q] && gray[q] > cut) {
          mark[q] = 1;
          stack.push(q);
        }
      }
    }
    if (!found || blob.n > found.n) found = blob;
  }
  if (!found) return all;
  const [bw, bh] = [found.x1 - found.x0 + 1, found.y1 - found.y0 + 1];
  const area = (bw * bh) / gray.length;
  if (area < 0.05 || area > 0.92 || found.n / (bw * bh) < 0.5) return all;
  const m = 0.02;
  const x = Math.max(0, found.x0 / w - m);
  const y = Math.max(0, found.y0 / h - m);
  return { x, y, w: Math.min(1, (found.x1 + 1) / w + m) - x, h: Math.min(1, (found.y1 + 1) / h + m) - y };
}

/** Sudut kemiringan tulisan. Pada sudut yang benar, baris huruf dan sela baris paling kontras. */
function tiltOf(image: ImageData): number {
  const { width: w, height: h } = image;
  const gray = grayOf(image);
  const ink: Array<[number, number, number]> = [];
  // Hanya perubahan tajam dari kiri ke kanan (tepi huruf); bayangan dan lipatan berubah pelan.
  for (let y = 1; y < h - 1; y++) for (let x = Math.round(w * 0.06); x < w * 0.94; x++) {
    const d = Math.abs(gray[y * w + x + 1] - gray[y * w + x - 1]);
    if (d > 36) ink.push([x - w / 2, y, d]);
  }
  if (ink.length < 400) return 0;
  let best = 0;
  let score = 0;
  let flat = 0;
  for (let deg = -14; deg <= 14; deg += 0.5) {
    const t = Math.tan((deg * Math.PI) / 180);
    const rows = new Float64Array(h * 2);
    for (const [x, y, d] of ink) rows[Math.round(y - x * t + h / 2)] += d;
    let n = 0;
    for (let i = 1; i < rows.length; i++) n += (rows[i] - rows[i - 1]) ** 2;
    if (deg === 0) flat = n;
    if (n > score) [score, best] = [n, deg];
  }
  return score > flat * 1.04 ? (best * Math.PI) / 180 : 0;
}

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** `from-image` memutar foto ponsel sesuai arah kameranya. Safari lama tidak punya opsinya, tapi `<img>` sudah memutarnya. */
async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
