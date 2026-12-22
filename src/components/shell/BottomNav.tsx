"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { revealNav, useScrollState } from "@/lib/hero-bus";
import { BOUNCE, SPRING } from "@/lib/horizon";
import { useReducedMotion } from "@/lib/hooks";
import { isActivePath, PRIMARY_NAV } from "@/lib/nav";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { tr } from "@/lib/i18n";

/**
 * Kapsul navigasi: empat tab dan tombol catat di tengah, melayang di atas
 * konten. Disembunyikan dari `lg` ke atas, tempat sidebar mengambil alih.
 *
 * Pill di belakang tab aktif tidak sekadar bergeser. Ujung depannya bergerak
 * lebih dulu dengan pegas dan ujung belakangnya menyusul sedikit terlambat,
 * jadi pill meregang seperti tetesan lalu memadat di tab tujuan. Itu dicapai
 * dengan menganimasikan `left` dan `right` pada durasi berbeda, bergantung
 * arah perpindahan. Semua tab berlabel, dan hanya tombol catat yang biru
 * penuh supaya tidak berebut perhatian dengan tab aktif. Saat halaman digulir turun kapsulnya menyingkir, dan kembali begitu
 * digulir naik.
 */
export function BottomNav() {
  const pathname = usePathname();
  const sheet = useTransactionSheet();
  const reduced = useReducedMotion();
  const { down } = useScrollState();

  const navRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const fabRef = useRef<HTMLButtonElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const prevIndex = useRef(-1);

  const activeIndex = PRIMARY_NAV.findIndex((i) => isActivePath(pathname, i.href));

  // Halaman baru selalu dibuka dengan navigasi terlihat.
  useLayoutEffect(() => {
    revealNav();
  }, [pathname]);

  /*
   * Posisi pill diukur dari elemen tab sesungguhnya setelah layout, bukan
   * dihitung dari indeks — lebar tab ikut lebar layar, dan tombol tengah
   * bukan tab. useLayoutEffect supaya pill sudah di tempatnya sebelum frame
   * pertama digambar. Ukuran tab tidak berubah saat tab aktif berganti (label
   * ditumpuk, tidak menambah lebar), jadi satu pengukuran per navigasi cukup.
   */
  useLayoutEffect(() => {
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;

    const place = (index: number, transition: string) => {
      const el = index >= 0 ? tabRefs.current[index] : null;
      if (!el) {
        pill.style.opacity = "0";
        return;
      }
      pill.style.transition = transition;
      pill.style.opacity = "1";
      pill.style.left = `${el.offsetLeft}px`;
      pill.style.right = `${nav.clientWidth - el.offsetLeft - el.offsetWidth}px`;
    };

    const from = prevIndex.current;
    if (from >= 0 && from !== activeIndex && activeIndex >= 0 && !reduced) {
      const lead = `440ms ${SPRING}`;
      const trail = `620ms ${BOUNCE} 30ms`;
      place(activeIndex, activeIndex > from ? `right ${lead}, left ${trail}` : `left ${lead}, right ${trail}`);
      // Ikon tab tujuan memantul sekali.
      const icon = tabRefs.current[activeIndex]?.querySelector(".dp-dock-icon");
      icon?.classList.remove("dp-dock-pop");
      void (icon as HTMLElement | null)?.offsetWidth;
      icon?.classList.add("dp-dock-pop");
    } else {
      place(activeIndex, "none");
    }
    prevIndex.current = activeIndex;

    // Ukur ulang hanya saat lebar JENDELA berubah (rotasi, jendela diubah
    // ukurannya). Dulu memakai ResizeObserver pada kapsul, dan dua hal
    // membuatnya memindahkan pill tanpa transisi di tengah luncuran: callback
    // pertamanya yang langsung terpanggil, dan perubahan lebar sesaat ketika
    // viewport ponsel menyesuaikan diri selama transisi halaman. Hasilnya pill
    // tampak melompat. `resize` di jendela tidak terpengaruh keduanya, dan
    // perubahan tinggi saja (bilah alamat muncul/hilang) diabaikan.
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      place(prevIndex.current, "none");
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeIndex, reduced]);

  const renderTab = (index: number) => {
    const { href, label, icon: Icon } = PRIMARY_NAV[index];
    const active = index === activeIndex;
    return (
      <Link
        key={href}
        href={href}
        ref={(el) => {
          tabRefs.current[index] = el;
        }}
        aria-current={active ? "page" : undefined}
        aria-label={label}
        className={cn(
          "dp-dock-tab relative z-[1] flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-[26px]",
          active ? "text-[#1f5da6]" : "text-ink-muted hover:text-ink",
        )}
        data-active={active || undefined}
      >
        <Icon aria-hidden className="dp-dock-icon size-[21px]" />
        <span aria-hidden className="dp-dock-label text-xs font-semibold leading-none">
          {label}
        </span>
      </Link>
    );
  };

  return (
    <nav
      aria-label={tr("Navigasi utama")}
      data-away={down || undefined}
      className="dp-dock-wrap pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(env(safe-area-inset-bottom),16px)] lg:hidden"
    >
      <div
        ref={navRef}
        className="dp-dock dp-panel pointer-events-auto relative mx-auto flex max-w-[398px] items-center rounded-[33px] p-[5px] backdrop-blur-xl"
      >
        <span
          ref={pillRef}
          aria-hidden
          className="dp-dock-pill absolute bottom-[5px] top-[5px] z-0 rounded-[28px] opacity-0"
        />

        {renderTab(0)}
        {renderTab(1)}

        <button
          ref={fabRef}
          type="button"
          onClick={() => {
            const r = fabRef.current?.getBoundingClientRect();
            sheet.open(undefined, r ? { origin: { x: r.left + r.width / 2, y: r.top + r.height / 2 } } : undefined);
          }}
          aria-label={tr("Catat transaksi baru")}
          className="dp-fab relative z-[2] mx-1 grid size-[58px] shrink-0 cursor-pointer place-items-center rounded-full bg-brand text-on-brand transition-transform duration-150 ease-[var(--ease-out)] active:scale-90"
        >
          <Plus aria-hidden className="size-6" strokeWidth={2.4} />
        </button>

        {renderTab(2)}
        {renderTab(3)}
      </div>
    </nav>
  );
}
