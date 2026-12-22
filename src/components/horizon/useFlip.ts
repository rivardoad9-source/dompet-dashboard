"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { useReducedMotion } from "@/lib/hooks";
import { SPRING } from "@/lib/horizon";

/**
 * Elemen bertanda `data-flip` yang berpindah tempat setelah render meluncur
 * dari posisi lamanya, bukan melompat: baris menutup celah saat satu dihapus,
 * dan isi Beranda naik saat pertanyaan terjawab.
 */
export function useFlip(ref: RefObject<HTMLElement | null>, signal: unknown) {
  const tops = useRef(new Map<string, number>());
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const base = root.getBoundingClientRect().top;
    const next = new Map<string, number>();
    const moved: Array<[HTMLElement, number]> = [];
    root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const y = el.getBoundingClientRect().top - base;
      const key = el.dataset.flip!;
      const old = tops.current.get(key);
      next.set(key, y);
      if (old === undefined || Math.abs(old - y) < 1 || Math.abs(old - y) > 400) return;
      const screenY = y + base;
      if (screenY > -200 && screenY < window.innerHeight + 200) moved.push([el, old - y]);
    });
    tops.current = next;
    if (reduced) return;
    for (const [el, dy] of moved) {
      el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 480, easing: SPRING });
    }
  }, [ref, signal, reduced]);
}
