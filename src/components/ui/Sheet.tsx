"use client";

import { X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { useReducedMotion } from "@/lib/hooks";
import { IconButton } from "./Button";
import { tr } from "@/lib/i18n";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SHEET_IN = "cubic-bezier(.32,.72,0,1)";
const EASE_OUT = "cubic-bezier(.23,1,.32,1)";

/** Lembar dari bawah di ponsel, dialog di tengah dari `sm` ke atas. */
const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 639.98px)").matches;

/**
 * One component, two presentations: a bottom sheet on phones and a centred
 * dialog from `sm` up.
 *
 * Gerak:
 * - masuk 380 ms dengan kurva sheet; kalau `origin` diberikan (titik tombol
 *   catat), lembarnya mekar sebagai lingkaran dari titik itu;
 * - keluar selalu lebih cepat dari masuk (240 ms), dan tetap dianimasikan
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

  const circle = (panel: HTMLElement, r: number) => {
    const b = panel.getBoundingClientRect();
    return `circle(${r}px at ${origin!.x - b.left}px ${origin!.y - b.top}px)`;
  };
  const farthest = (panel: HTMLElement) => {
    const b = panel.getBoundingClientRect();
    const x = origin!.x - b.left;
    const y = origin!.y - b.top;
    return Math.hypot(Math.max(x, b.width - x), Math.max(y, b.height - y));
  };

  /* ---- Masuk ---- */
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel || !scrim) return;
    panel.getAnimations().forEach((a) => a.cancel());
    scrim.getAnimations().forEach((a) => a.cancel());
    if (reduced) {
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
      return;
    }
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: EASE_OUT });
    const phone = isPhone();
    if (phone && origin) {
      panel.animate([{ clipPath: circle(panel, 24) }, { clipPath: circle(panel, farthest(panel)) }], {
        duration: 540,
        easing: SHEET_IN,
      });
    } else if (phone) {
      panel.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 380, easing: SHEET_IN });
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
      phone && origin
        ? panel.animate([{ clipPath: circle(panel, farthest(panel)) }, { clipPath: circle(panel, 24) }], {
            duration: 320,
            easing: EASE_OUT,
            fill: "forwards",
          })
        : phone
          ? panel.animate([{ transform: "none" }, { transform: "translateY(105%)" }], {
              duration: 240,
              easing: EASE_OUT,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        onClose();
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
  }, [open, onClose]);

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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          "dp-sheet relative flex max-h-[92dvh] w-full flex-col overflow-hidden bg-surface shadow-float",
          "rounded-t-[28px] sm:rounded-card",
          size === "lg" ? "sm:max-w-2xl" : "sm:max-w-md",
        )}
      >
        {/* Grab handle — a familiar affordance that this panel dismisses downward. */}
        <div className="flex justify-center pt-3 sm:hidden">
          <span aria-hidden className="h-1.5 w-11 rounded-full bg-line-strong" />
        </div>

        {bare ? (
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
        ) : (
        <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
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
          <footer className="dp-safe-bottom border-t border-line bg-surface px-5 py-4">{footer}</footer>
        ) : (
          <div className="dp-safe-bottom pb-4" />
        )}
      </div>
    </div>,
    document.body,
  );
}
