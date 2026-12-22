"use client";

import { useMemo, useRef } from "react";
import { getCategory } from "@/lib/categories";
import { formatIDR, plain, todayISO } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import { SPRING } from "@/lib/horizon";
import { dateLocale, tr } from "@/lib/i18n";
import { actions } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { useTransactionDetail } from "@/components/transaction/TransactionDetail";
import { useRecorded } from "@/components/transaction/useRecorded";
import { useToast } from "@/components/ui/Toast";
import { useFlip } from "./useFlip";

const GO = 90;

export const newestFirst = (a: Transaction, b: Transaction) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt;

/**
 * Daftar transaksi dengan rel tanggal di kiri. Dipakai Beranda dan Riwayat.
 *
 * Geser baris ke kiri untuk menghapus, ke kanan untuk mencatatnya lagi hari
 * ini. Keduanya jalan pintas: tombolnya tetap ada di layar detail.
 */
export function TxRows({ list, privacy, onSwiped }: { list: Transaction[]; privacy: boolean; onSwiped?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const detail = useTransactionDetail();
  const toast = useToast();
  const recorded = useRecorded();
  /** Klik yang menyusul sebuah geseran tidak boleh membuka detail. */
  const swiped = useRef(false);
  const today = todayISO();

  const days = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of [...list].sort(newestFirst)) {
      const day = map.get(t.date);
      if (day) day.push(t);
      else map.set(t.date, [t]);
    }
    return [...map];
  }, [list]);
  useFlip(root, days);

  function remove(tx: Transaction) {
    actions.deleteTransaction(tx.id);
    toast.show(tr("{v0} dihapus", { v0: tx.note || getCategory(tx.categoryId).label }), {
      action: { label: tr("Urungkan"), onClick: () => actions.restoreTransaction(tx) },
    });
  }

  function onPointerDown(e: React.PointerEvent) {
    swiped.current = false;
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-swipe]");
    const tx = row && list.find((t) => t.id === row.dataset.swipe);
    if (!row || !tx || e.button) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const id = e.pointerId;
    let dx = 0;
    let under: HTMLElement | null = null;

    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
    const clean = () => {
      under?.remove();
      row.style.cssText = "";
    };
    const cancel = () => {
      stop();
      clean();
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const x = ev.clientX - x0;
      if (!under) {
        if (Math.abs(ev.clientY - y0) > 10) return stop();
        if (Math.abs(x) < 10) return;
        row.getAnimations().forEach((a) => a.cancel());
        under = document.createElement("div");
        under.className = "hz-under-row";
        under.setAttribute("aria-hidden", "true");
        under.style.cssText = `top:${row.offsetTop}px;height:${row.offsetHeight}px`;
        row.before(under);
        row.style.cssText = "position:relative;background:#fff;transition:none";
      }
      // Pemasukan jarang berulang persis, jadi hanya bisa digeser untuk dihapus.
      dx = tx.type === "in" ? Math.min(0, x) : x;
      under.dataset.side = dx < 0 ? "del" : "again";
      under.toggleAttribute("data-go", Math.abs(dx) > GO);
      under.textContent = dx < 0 ? tr("Hapus") : tr("Catat lagi hari ini");
      row.style.transform = `translateX(${dx}px)`;
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      if (!under) return;
      swiped.current = true;
      const from = { transform: `translateX(${dx}px)` };
      const go = Math.abs(dx) > GO;
      const act = () => {
        clean();
        if (!go) return;
        onSwiped?.();
        if (dx < 0) remove(tx);
        else recorded({ type: tx.type, amount: tx.amount, categoryId: tx.categoryId, note: tx.note, date: todayISO() });
      };
      if (reduced) return act();
      row
        .animate([from, { transform: go && dx < 0 ? "translateX(-110%)" : "none" }], { duration: go && dx < 0 ? 180 : 260, easing: go && dx < 0 ? "ease-out" : SPRING, fill: "forwards" })
        .finished.then((a) => {
          a.cancel();
          act();
        }, clean);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  }

  return (
    <div ref={root} onPointerDown={onPointerDown}>
      {days.map(([date, items]) => {
        const d = new Date(`${date}T00:00:00`);
        return (
          <section key={date} className="hz-day" data-date={date}>
            <div className="hz-rail" data-flip={`d${date}`} data-now={date === today || undefined}>
              <b>{d.getDate()}</b>
              <span>{date === today ? tr("Hari ini") : d.toLocaleDateString(dateLocale(), { weekday: "short" })}</span>
            </div>
            <div className="hz-rows">
              {items.map((t) => {
                const cat = getCategory(t.categoryId);
                const Icon = cat.icon;
                const income = t.type === "in";
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-swipe={t.id}
                    data-flip={t.id}
                    className="hz-row"
                    onClick={(e) => {
                      if (swiped.current) swiped.current = false;
                      else detail.open(t, e.currentTarget);
                    }}
                    aria-label={tr("{v0}, {v1} {v2}. Buka detail", {
                      v0: t.note || cat.label,
                      v1: income ? tr("pemasukan") : tr("pengeluaran"),
                      v2: privacy ? tr("disembunyikan") : formatIDR(t.amount),
                    })}
                  >
                    <Icon aria-hidden className="size-5" style={{ color: `var(${cat.colorVar})` }} />
                    <span className="n">{t.note || cat.label}</span>
                    <span className="a" data-in={income || undefined}>
                      {income ? "+" : ""}
                      {plain(t.amount, privacy)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
