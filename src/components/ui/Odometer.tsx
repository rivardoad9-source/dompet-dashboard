"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { formatIDR, MASK } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";

const DIGITS = "0123456789";

/**
 * Nominal rupiah yang digitnya berguling seperti odometer.
 *
 * Setiap digit adalah kolom 0–9 yang digeser vertikal; pemisah ribuan diam di
 * tempat. Kolom berguling berurutan dari kanan, 35 ms per kolom, sehingga
 * perubahannya terbaca sebagai satu gerakan. Saat jumlah digit berubah
 * (7.723.000 → 16.223.000) kolom baru dibangun lalu dimulai dari digit lama
 * yang sejajar kanan — kolom tambahan mulai dari 0 — supaya momen terpenting,
 * uang besar masuk, tetap berguling dan tidak sekadar muncul.
 *
 * DOM-nya dikelola langsung, bukan lewat state: satu perubahan nominal tidak
 * perlu memicu render ulang React, dan gerakan yang sedang berjalan bisa
 * disambung dari posisinya sekarang.
 *
 * `from` dipakai sekali saat komponen dipasang: nilai awal sebelum berguling ke
 * `value`, mis. 0 untuk animasi pembukaan.
 */
export function Odometer({
  value,
  privacy = false,
  from,
  className,
}: {
  value: number;
  privacy?: boolean;
  from?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<string>("");
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const host = ref.current;
    if (!host || privacy) {
      shown.current = "";
      return;
    }

    const negative = value < 0;
    const text = Math.abs(Math.round(value)).toLocaleString("id-ID");
    let prev = shown.current;
    if (!prev && from !== undefined && !reduced) prev = Math.abs(Math.round(from)).toLocaleString("id-ID");
    const old = [...prev].filter((c) => DIGITS.includes(c));
    const rebuild = prev.length !== text.length || !host.querySelector(".dp-odo-col");

    if (rebuild) {
      host.textContent = "";
      const sign = document.createElement("span");
      sign.className = "dp-odo-sign";
      host.appendChild(sign);
      host.appendChild(document.createTextNode("Rp "));
      for (const c of text) {
        const cell = document.createElement("span");
        cell.className = "dp-odo-cell";
        if (DIGITS.includes(c)) {
          const col = document.createElement("span");
          col.className = "dp-odo-col";
          for (const d of DIGITS) {
            const s = document.createElement("span");
            s.textContent = d;
            col.appendChild(s);
          }
          cell.appendChild(col);
        } else {
          const s = document.createElement("span");
          s.className = "dp-odo-sep";
          s.textContent = c;
          cell.appendChild(s);
        }
        host.appendChild(cell);
      }
    }
    (host.querySelector(".dp-odo-sign") as HTMLElement).textContent = negative ? "−" : "";

    const cols = [...host.querySelectorAll<HTMLElement>(".dp-odo-col")];
    const digits = [...text].filter((c) => DIGITS.includes(c)).map(Number);
    const animate = !reduced && (!rebuild || old.length > 0);

    if (rebuild) {
      // Mulai dari digit lama yang sejajar kanan, tanpa transisi.
      const offset = cols.length - old.length;
      cols.forEach((col, k) => {
        col.style.transition = "none";
        const start = animate ? Number(old[k - offset] ?? 0) : digits[k];
        col.style.transform = `translateY(${-start * 1.2}em)`;
      });
      void host.offsetWidth;
      cols.forEach((col) => (col.style.transition = ""));
    }
    if (!animate) cols.forEach((col) => (col.style.transition = "none"));
    cols.forEach((col, k) => {
      col.style.transitionDelay = `${(cols.length - 1 - k) * 35}ms`;
      col.style.transform = `translateY(${-digits[k] * 1.2}em)`;
    });
    if (!animate) {
      void host.offsetWidth;
      cols.forEach((col) => (col.style.transition = ""));
    }
    shown.current = text;
    // `from` hanya berlaku pada pemasangan pertama — sengaja tidak masuk deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, privacy, reduced]);

  if (privacy) {
    return <span className={cn("tabular-nums", className)}>{MASK}</span>;
  }

  return (
    <span
      ref={ref}
      role="img"
      aria-label={formatIDR(value)}
      className={cn("dp-odo tabular-nums", className)}
    />
  );
}
