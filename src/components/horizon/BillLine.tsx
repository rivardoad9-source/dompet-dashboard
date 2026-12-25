"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { BillStatus } from "@/lib/bills";
import { getCategory } from "@/lib/categories";
import { tr } from "@/lib/i18n";

const GAP = 35;
const EDGE = 16;

const daysOf = (now: Date) => new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
/** Tanggal 31 di bulan yang hanya punya 30 hari jatuh di tanggal 30. */
export const dayIn = (day: number, now: Date) => Math.min(day, daysOf(now));

/** Geser label yang berdekatan supaya tidak bertumpuk, tanpa keluar dari garis. */
export function spread(ideal: number[], width: number): number[] {
  const n = ideal.length;
  const gap = Math.min(GAP, n > 1 ? (width - 2 * EDGE) / (n - 1) : GAP);
  const x = [...ideal];
  for (let round = 0; round < 40; round++) {
    for (let i = 1; i < n; i++) {
      const d = gap - (x[i] - x[i - 1]);
      if (d > 0) {
        x[i] += d / 2;
        x[i - 1] -= d / 2;
      }
    }
  }
  for (let i = 0; i < n; i++) x[i] = Math.max(x[i], EDGE + i * gap);
  for (let i = n - 1; i >= 0; i--) x[i] = Math.min(x[i], width - EDGE - (n - 1 - i) * gap);
  return x;
}

/**
 * Tagihan digantung di garis bulan ini, panjangnya mengikuti nominal. Lewat
 * delapan tagihan labelnya terlalu rapat untuk disentuh, jadi yang ditampilkan
 * delapan terbesar; daftar di bawahnya tetap lengkap.
 */
export function BillLine({ bills, now, onOpen }: { bills: BillStatus[]; now: Date; onOpen: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(350);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const big = new Set([...bills].sort((a, b) => b.amount - a.amount).slice(0, 8));
  const shown = bills.filter((b) => big.has(b));
  const days = daysOf(now);
  const at = (day: number) => ((dayIn(day, now) - 0.5) / days) * width;
  const x = spread(shown.map((b) => at(b.day)), width);
  const max = Math.max(1, ...shown.map((b) => b.amount));

  return (
    <div ref={ref} className="hz-line">
      <div className="hz-str">
        <i style={{ width: at(now.getDate()) }} />
      </div>
      <svg aria-hidden>
        {shown.map((b, i) => (
          <path key={b.key} d={`M${at(b.day)} 9C${at(b.day)} 20 ${x[i]} 14 ${x[i]} 28`} fill="none" stroke="#0f2438" strokeOpacity=".45" strokeWidth="1.5" />
        ))}
      </svg>
      <span className="hz-today" style={{ left: at(now.getDate()) }} />
      {shown.map((b, i) => {
        const Icon = getCategory(b.categoryId).icon;
        return (
          <button
            key={b.key}
            type="button"
            className="hz-tag"
            data-paid={b.paidOn ? true : undefined}
            style={{ left: x[i], height: 52 + Math.sqrt(b.amount / max) * 50, ["--i" as string]: i }}
            aria-label={tr("{v0}, tanggal {v1}, {v2}", { v0: b.name, v1: dayIn(b.day, now), v2: b.paidOn ? tr("lunas") : tr("belum dibayar") })}
            onClick={() => onOpen(b.key)}
          >
            <Icon aria-hidden className="size-[17px]" />
            <span>{dayIn(b.day, now)}</span>
          </button>
        );
      })}
    </div>
  );
}
