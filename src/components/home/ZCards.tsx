"use client";

import { ChevronRight, SquarePlay } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { safeToSpend, trackedBills, pastMonths, type BillStatus } from "@/lib/bills";
import { getCategory } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDateHuman, formatIDR, monthName } from "@/lib/format";
import { liquidBalance } from "@/lib/stats";
import { useStore } from "@/lib/store";
import { Sheet } from "@/components/ui/Sheet";
import { RecapStory } from "@/components/recap/RecapStory";
import { dateLocale, tr } from "@/lib/i18n";

const money = (n: number, privacy: boolean) => (privacy ? "Rp ••••" : formatIDR(Math.round(n)));

/** Ikon kategori di lingkaran berwarna lembut — sama dengan baris transaksi. */
export function CategoryDot({ categoryId, size = 40 }: { categoryId: string; size?: number }) {
  const c = getCategory(categoryId);
  const Icon = c.icon;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full"
      style={{
        width: size,
        height: size,
        color: `var(${c.colorVar})`,
        background: `color-mix(in oklab, var(${c.colorVar}) 14%, var(--surface))`,
      }}
    >
      <Icon className={size > 44 ? "size-6" : "size-[19px]"} />
    </span>
  );
}

/** Teks jatuh tempo: "Due tomorrow", "Late 2 days", "Paid yesterday". */
export function billDueText(b: BillStatus): { text: string; tone: "" | "soon" | "late" } {
  if (b.paid && b.paidOn) return { text: tr("Dibayar {v0}", { v0: formatDateHuman(b.paidOn) }), tone: "" };
  if (b.daysUntil < 0) return { text: tr("Telat {v0} hari", { v0: -b.daysUntil }), tone: "late" };
  if (b.daysUntil === 0) return { text: tr("Jatuh tempo hari ini"), tone: "soon" };
  if (b.daysUntil === 1) return { text: tr("Jatuh tempo besok"), tone: "soon" };
  return {
    text: tr("{v0}, {v1} hari lagi", {
      v0: b.due.toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short" }),
      v1: b.daysUntil,
    }),
    tone: b.daysUntil <= 3 ? "soon" : "",
  };
}

export const toneClass = (tone: "" | "soon" | "late") =>
  tone === "late" ? "font-semibold text-danger" : tone === "soon" ? "font-semibold text-warning" : "text-ink-muted";

/* ==========================================================================
   Banner Recap
   ========================================================================== */

export function RecapBanner() {
  const { state } = useStore();
  const [open, setOpen] = useState<HTMLElement | null>(null);
  const now = new Date();
  const last = pastMonths(state.transactions, now)[0];
  const prevKey = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastKey = `${prevKey.getFullYear()}-${String(prevKey.getMonth() + 1).padStart(2, "0")}`;
  // Hanya di minggu pertama bulan baru, dan hanya kalau bulan lalu punya catatan.
  if (now.getDate() > 7 || last !== lastKey) return null;

  return (
    <>
      <button
        type="button"
        onClick={(e) => setOpen(e.currentTarget)}
        className="zw-recap-banner mt-3.5 flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left text-white"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">
            {tr("Rekap {v0} sudah siap", { v0: monthName(Number(last.slice(5, 7)) - 1) })}
          </span>
          <span className="block text-[13px] opacity-90">{tr("Enam kartu tentang bulan itu")}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/20">
          <SquarePlay className="size-5" />
        </span>
      </button>
      {open ? <RecapStory monthKey={last} from={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/* ==========================================================================
   Safe to spend
   ========================================================================== */

export function SafeCard() {
  const { state } = useStore();
  const privacy = state.settings.privacy;
  const [explain, setExplain] = useState(false);
  const balance = liquidBalance(state);
  const s = useMemo(() => safeToSpend(state, balance), [state, balance]);

  if (!s) {
    return (
      <section className="zw-card mt-3.5 p-4 px-[18px]">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Aman dipakai hari ini")}</h2>
        <p className="mt-1.5 text-[13px] text-ink-muted">
          {tr("Catat pemasukanmu selama sebulan, lalu kartu ini berubah jadi angka harian.")}
        </p>
      </section>
    );
  }

  const over = s.leftToday < 0;
  const pct = s.perDay ? Math.min(100, (s.spentToday / s.perDay) * 100) : 100;

  return (
    <>
      <button type="button" onClick={() => setExplain(true)} className="zw-card mt-3.5 block w-full p-4 px-[18px] text-left">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[15px] font-semibold text-ink">{tr("Aman dipakai hari ini")}</span>
          <span className="whitespace-nowrap text-[13px] text-ink-muted">
            {s.limitedBy === "cash" ? tr("Dibatasi cash") : tr("Rata-rata {v0} bulan", { v0: s.months.length })}
          </span>
        </span>
        <span className={cn("mt-1.5 block text-[22px] font-bold tabular-nums tracking-tight", over ? "text-danger" : "text-ink")}>
          {money(Math.max(0, s.leftToday), privacy)}
        </span>
        <span className="mt-2.5 block h-2 overflow-hidden rounded bg-surface-2" aria-hidden>
          <span
            className={cn("block h-full rounded transition-[width] duration-700", over ? "bg-danger" : "bg-brand")}
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className="mt-2 block text-[13px] text-ink-muted">
          {over ? (
            <>
              <b className="font-semibold text-danger">{tr("Lewat {v0} hari ini.", { v0: money(-s.leftToday, privacy) })}</b>{" "}
              {tr("Angka besok sedikit mengecil.")}
            </>
          ) : (
            tr("Terpakai {v0} dari {v1} hari ini. Pola yang sama untuk {v2} hari lagi.", {
              v0: money(s.spentToday, privacy),
              v1: money(s.perDay, privacy),
              v2: s.limitedBy === "cash" ? s.cashDays : s.incomeDays,
            })
          )}
        </span>
      </button>

      <Sheet open={explain} onClose={() => setExplain(false)} title={tr("Cara angka hari ini dihitung")}>
        <ul className="zw-math">
          <li>
            <span>{tr("Rata-rata pemasukan, {v0} bulan", { v0: s.months.length })}</span>
            <span>{money(s.avgIncome, privacy)}</span>
          </li>
          <li>
            <span>{tr("Tagihan yang dilacak")}</span>
            <span>− {money(s.fixedBills, privacy)}</span>
          </li>
          <li>
            <span>{tr("Belanja bulan ini sebelum hari ini")}</span>
            <span>− {money(s.spentBefore, privacy)}</span>
          </li>
          {s.incomeNext > 0 ? (
            <li>
              <span>{tr("Jatah {v0} hari awal bulan depan", { v0: s.incomeDays - s.daysLeft })}</span>
              <span>+ {money(s.incomeNext, privacy)}</span>
            </li>
          ) : null}
          <li className={cn(s.limitedBy === "income" && "zw-pick")}>
            <span>{tr("Per hari untuk {v0} hari", { v0: s.incomeDays })}</span>
            <span>{money(s.perDayIncome, privacy)}</span>
          </li>
        </ul>
        <ul className="zw-math mt-3">
          <li>
            <span>{tr("Cash pagi ini")}</span>
            <span>{money(s.cashMorning, privacy)}</span>
          </li>
          <li>
            <span>{tr("Tagihan yang belum dibayar")}</span>
            <span>− {money(s.unpaidBills, privacy)}</span>
          </li>
          {s.cashNextBills > 0 ? (
            <li>
              <span>{tr("Tagihan awal bulan depan")}</span>
              <span>− {money(s.cashNextBills, privacy)}</span>
            </li>
          ) : null}
          <li className={cn(s.limitedBy === "cash" && "zw-pick")}>
            <span>{tr("Per hari untuk {v0} hari", { v0: s.cashDays })}</span>
            <span>{money(s.perDayCash, privacy)}</span>
          </li>
        </ul>
        <p className="mt-3 pb-3 text-[13px] leading-relaxed text-ink-muted">
          {tr("Angka hari ini memakai yang lebih kecil dari keduanya, dibulatkan ke bawah, supaya rata-rata bulan bagus tidak menjanjikan uang yang tidak ada di tangan.")}
        </p>
      </Sheet>
    </>
  );
}

/* ==========================================================================
   Tagihan berikutnya
   ========================================================================== */

export function NextBillCard() {
  const { state } = useStore();
  const next = useMemo(() => trackedBills(state).find((b) => !b.paid), [state]);
  if (!next) return null;
  const due = billDueText(next);
  return (
    <Link href="/tagihan" className="zw-card mt-3.5 grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 p-3 px-3.5">
      <CategoryDot categoryId={next.categoryId} />
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-ink-muted">{tr("Tagihan berikutnya")}</span>
        <span className="block truncate text-[15px] font-semibold text-ink">{next.name}</span>
      </span>
      <span className="flex items-center gap-1 text-right">
        <span>
          <span className="block whitespace-nowrap text-[15px] font-semibold tabular-nums text-ink">
            {money(next.amount, state.settings.privacy)}
          </span>
          <span className={cn("block whitespace-nowrap text-xs", toneClass(due.tone))}>{due.text}</span>
        </span>
        <ChevronRight className="size-4 text-ink-faint" />
      </span>
    </Link>
  );
}
