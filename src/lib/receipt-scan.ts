"use client";

import type { Worker } from "tesseract.js";
import { readReceipt, rowsOf, type OcrRow, type Receipt } from "./receipt";
import { prepare } from "./receipt-image";

/**
 * Membaca foto struk sepenuhnya di perangkat. Mesinnya (Tesseract, dari domain
 * sendiri) baru diunduh saat pertama kali dipakai, dan fotonya tidak pernah
 * dikirim maupun disimpan.
 */
export type ScanProblem = "photo" | "engine" | "unreadable";
export class ScanError extends Error {
  constructor(public problem: ScanProblem) {
    super(problem);
  }
}

export interface Scan extends Receipt {
  /** Potongan foto di sekitar total, supaya pengguna bisa mencocokkan dengan matanya sendiri. */
  strip: string | null;
}

const LIMIT = 90_000;
let engine: Promise<Worker> | null = null;
let onLoad: ((ratio: number) => void) | null = null;

function start(): Promise<Worker> {
  engine ??= (async () => {
    const { createWorker, PSM } = await import("tesseract.js");
    // Worker yang gagal diunduh tidak memberi kabar apa pun, jadi diperiksa dulu.
    if (!(await fetch("/ocr/worker.min.js")).ok) throw new Error("ocr");
    const seen = new Map<string, number>();
    const worker = await createWorker("ind", 1, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr",
      langPath: "/ocr",
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === "recognizing text") return;
        seen.set(m.status, m.progress);
        onLoad?.(Math.min(1, [...seen.values()].reduce((a, b) => a + b, 0) / 4));
      },
    });
    // Struk satu kolom: dibaca sebagai satu blok supaya kolom harga di kanan tidak terbuang.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    return worker;
  })();
  engine.catch(() => (engine = null));
  return engine;
}

/** Lepaskan memori (sekitar 100 MB) begitu layarnya ditutup. */
export function stopScanner() {
  const running = engine;
  engine = null;
  onLoad = null;
  running?.then((w) => w.terminate()).catch(() => {});
}

function stripOf(photo: HTMLCanvasElement, row: OcrRow | undefined): string | null {
  if (!row) return null;
  const tall = row.y1 - row.y0;
  const y = Math.max(0, row.y0 - tall * 0.7);
  const h = Math.min(photo.height - y, tall * 2.4);
  const x = Math.max(0, row.x0 - tall);
  const w = Math.min(photo.width - x, row.x1 - row.x0 + tall * 2);
  if (w < 8 || h < 8) return null;
  const k = Math.min(1, 720 / w);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  c.getContext("2d")?.drawImage(photo, x, y, w, h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

/** Menyerah kalau unduhannya tidak bergerak sama sekali selama 40 detik. */
function stalled(): Promise<never> {
  return new Promise((_, reject) => {
    const tell = onLoad;
    let timer = window.setTimeout(reject, 40_000);
    onLoad = (ratio) => {
      window.clearTimeout(timer);
      if (ratio < 1) timer = window.setTimeout(reject, 40_000);
      tell?.(ratio);
    };
    engine?.then(() => window.clearTimeout(timer)).catch(() => {});
  });
}

export async function scanReceipt(file: Blob, today: string, on: { loading: (ratio: number) => void; reading: () => void }): Promise<Scan> {
  onLoad = on.loading;
  const waking = start();
  waking.catch(() => {});
  const { clean, photo } = await prepare(file).catch(() => {
    throw new ScanError("photo");
  });
  const worker = await Promise.race([waking, stalled()]).catch(() => {
    stopScanner();
    throw new ScanError("engine");
  });
  on.reading();

  let timer = 0;
  const late = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      stopScanner();
      reject(new ScanError("unreadable"));
    }, LIMIT);
  });
  try {
    const { data } = await Promise.race([worker.recognize(clean, {}, { blocks: true, text: false }), late]);
    const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
    const rows = rowsOf(words.map((w) => ({ text: w.text, confidence: w.confidence, ...w.bbox })));
    const receipt = readReceipt(rows, today);
    if (receipt.total === null && !receipt.shop && !receipt.date) throw new ScanError("unreadable");
    return { ...receipt, strip: receipt.line === null ? null : stripOf(photo, rows[receipt.line]) };
  } finally {
    window.clearTimeout(timer);
  }
}
