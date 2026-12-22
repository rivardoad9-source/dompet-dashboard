"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { SPRING } from "@/lib/horizon";
import { useReducedMotion } from "@/lib/hooks";
import { isActivePath, NAV_ITEMS } from "@/lib/nav";

/** Halaman terakhir yang dirender, untuk menentukan arah perpindahan. */
let lastIndex = -1;

function indexOf(pathname: string): number {
  return NAV_ITEMS.findIndex((i) => isActivePath(pathname, i.href));
}

/**
 * Transisi antar halaman.
 *
 * Template dipasang ulang di setiap navigasi (berbeda dengan layout), jadi
 * efek di sini berjalan tepat saat halaman baru muncul. Isi baru masuk dari
 * arah tab tujuan — ke kanan di kapsul navigasi berarti masuk dari kanan —
 * searah dengan pill yang meluncur, sehingga keduanya terbaca sebagai satu
 * gerakan. Kunjungan pertama tidak dianimasikan: Beranda punya animasi
 * pembukaannya sendiri.
 */
export default function Template({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const el = ref.current;
    const next = indexOf(pathname);
    const prev = lastIndex;
    lastIndex = next;
    if (!el || prev < 0 || prev === next) return;
    const dir = next > prev ? 1 : -1;
    el.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: `translateX(${dir * 40}px)` },
            { opacity: 1, transform: "none" },
          ],
      { duration: reduced ? 150 : 460, easing: SPRING },
    );
    // Hanya saat halaman ini dipasang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={ref} className="dp-page">
      {children}
    </div>
  );
}
