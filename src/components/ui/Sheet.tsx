"use client";

import { X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useReducedMotion } from "@/lib/hooks";
import { SPRING } from "@/lib/horizon";
import { useBackToClose } from "@/lib/layers";
import { IconButton } from "./Button";
import { tr } from "@/lib/i18n";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const EASE_OUT = "cubic-bezier(.23,1,.32,1)";

/** Lembar dari bawah di ponsel, dialog di tengah dari `sm` ke atas. */
const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 639.98px)").matches;

/**
 * One component, two presentations: a bottom sheet on phones and a centred
 * dialog from `sm` up.
 *
 * Gerak:
 * - masuk dengan pegas; kalau `origin` diberikan (tombol catat), lembarnya
 *   membesar dari bawah alih-alih meluncur penuh;
 * - bisa ditarik ke bawah, dan tombol back HP menutupnya (`useBackToClose`);
 * - keluar selalu lebih cepat dari masuk, dan tetap dianimasikan
 *   meskipun penutupnya datang dari induk (`open` jadi false) — komponen ini
 *   menahan dirinya di layar sampai animasi keluar selesai;
 * - semuanya lewat Web Animations, jadi menutup di tengah animasi masuk
 *   melanjutkan dari posisi sekarang, bukan melompat.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  origin = null,
  bare = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "md" | "lg";
  origin?: { x: number; y: number } | null;
  /** Tanpa kepala bawaan: judul hanya untuk pembaca layar, isi mengatur tombol tutupnya sendiri. */
  bare?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLButtonElement>(null);
  const restoreFocusTo = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();
  const reduced = useReducedMotion();

  /* Tetap terpasang selama animasi keluar berjalan. */
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  const openRef = useRef(open);
  useLayoutEffect(() => {
    openRef.current = open;
  }, [open]);

  useBackToClose(open, onClose);
  // Lewat ref: penutup yang berganti tiap render tidak boleh mengulang efek fokus.
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  /*
   * Tarik ke bawah untuk menutup. Berlaku di gagang, kepala lembar, dan bagian
   * isi yang ditandai `hz-drag` (tidak bisa digulir, jadi tidak berebut gestur).
   */
  const dragged = useRef(0);
  function startDrag(e: React.PointerEvent) {
    const panel = panelRef.current;
    const target = e.target as HTMLElement;
    if (!panel || !isPhone() || !target.closest(".hz-drag") || target.closest("button, input, a")) return;
    const y0 = e.clientY;
    const id = e.pointerId;
    dragged.current = 0;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      dragged.current = Math.max(0, ev.clientY - y0);
      panel.style.transform = `translateY(${dragged.current}px)`;
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const from = dragged.current;
      if (from > 90 && ev.type === "pointerup") return onClose();
      dragged.current = 0;
      panel.style.transform = "";
      if (from > 4 && !reduced) panel.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 280, easing: SPRING });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  /* ---- Masuk ---- */
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel || !scrim) return;
    panel.getAnimations().forEach((a) => a.cancel());
    panel.style.transform = "";
    dragged.current = 0;
    scrim.getAnimations().forEach((a) => a.cancel());
    if (reduced) {
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
      return;
    }
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE_OUT });
    const phone = isPhone();
    if (phone && origin) {
      // Hanya transform dan opacity: tetap mulus di ponsel lambat.
      panel.style.transformOrigin = "50% 100%";
      panel.animate([{ transform: "translateY(46%) scale(.86)" }, { transform: "none" }], { duration: 560, easing: SPRING });
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, easing: "ease-out" });
    } else if (phone) {
      panel.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 520, easing: SPRING });
    } else {
      panel.animate(
        [
          { transform: "translateY(12px) scale(.97)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 260, easing: EASE_OUT },
      );
    }
    // Hanya saat dibuka; origin dibaca pada saat itu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /* ---- Keluar ---- */
  useEffect(() => {
    if (open || !present) return;
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel || !scrim) {
      setPresent(false);
      return;
    }
    let done = false;
    const finish = () => {
      // Dibuka lagi di tengah animasi keluar: biarkan tetap terpasang.
      if (done || openRef.current) return;
      done = true;
      setPresent(false);
    };
    if (reduced) {
      panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" }).onfinish = finish;
      return;
    }
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: EASE_OUT, fill: "forwards" });
    const phone = isPhone();
    const anim =
      phone
        ? panel.animate([{ transform: `translateY(${dragged.current}px)` }, { transform: "translateY(105%)" }], {
              duration: 340,
              easing: SPRING,
              fill: "forwards",
            })
          : panel.animate(
              [
                { transform: "none", opacity: 1 },
                { transform: "translateY(8px) scale(.97)", opacity: 0 },
              ],
              { duration: 180, easing: EASE_OUT, fill: "forwards" },
            );
    anim.onfinish = finish;
    anim.oncancel = finish;
    const safety = window.setTimeout(finish, 600);
    return () => window.clearTimeout(safety);
  }, [open, present, reduced]);

  /* ---- Fokus, Escape, kunci Tab, kunci gulir ---- */
  useEffect(() => {
    if (!open) return;

    restoreFocusTo.current = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    // `autoFocus` milik isi sheet (mis. kolom nominal) sudah bekerja lebih
    // dulu; jangan direbut tombol Tutup.
    if (panel && !panel.contains(document.activeElement)) {
      const target =
        panel.querySelector<HTMLElement>("[data-autofocus]") ?? panel.querySelector<HTMLElement>(FOCUSABLE);
      target?.focus();
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      // Keep Tab inside the dialog while it's open.
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      restoreFocusTo.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!present || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6",
        !open && "pointer-events-none",
      )}
    >
      <button
        ref={scrimRef}
        type="button"
        aria-label={tr("Tutup")}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
        style={{ background: "var(--sheet-scrim)" }}
        tabIndex={-1}
      />

      <div
        ref={panelRef}
        onPointerDown={startDrag}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          "dp-sheet relative flex max-h-[92dvh] w-full flex-col overflow-hidden bg-surface shadow-float",
          "rounded-t-[30px] sm:rounded-card",
          size === "lg" ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        {/* Grab handle — a familiar affordance that this panel dismisses downward. */}
        <div className="hz-drag flex justify-center pb-1 pt-2 sm:hidden">
          <span aria-hidden className="h-1 w-9 rounded-full bg-[#c6d3e0]" />
        </div>

        {bare ? (
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
        ) : (
        <header className="hz-drag flex items-start justify-between gap-3 px-5 pb-3 pt-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-[17px] font-semibold tracking-tight text-ink">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-[13px] text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton label={tr("Tutup")} onClick={onClose} className="-mr-1 -mt-1">
            <X className="size-5" />
          </IconButton>
        </header>
        )}

        <div className="dp-no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-2">{children}</div>

        {footer ? (
          <footer className="border-t border-line bg-surface px-5 pt-4 pb-[max(env(safe-area-inset-bottom),16px)]">{footer}</footer>
        ) : (
          /* Layar pendek: keypad harus muat tanpa digulir. */
          <div className="pb-[env(safe-area-inset-bottom)] [@media(min-height:700px)]:pb-[max(env(safe-area-inset-bottom),16px)]" />
        )}
      </div>
    </div>,
    document.body,
  );
}
