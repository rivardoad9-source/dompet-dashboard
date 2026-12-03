"use client";

import { useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { formatIDR, MASK, monthShort, toISO, weekdayShorts } from "@/lib/format";
import type { Transaction } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { tr } from "@/lib/i18n";


/** Senin minggu berjalan, pukul 00.00 waktu lokal. */
function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function shortDate(d: Date): string {
  return `${d.getDate()} ${monthShort(d.getMonth())}`;
}

/**
 * Pengeluaran minggu berjalan, Senin sampai Minggu.
 *
 * Menjawab "minggu ini aku sudah keluar berapa, dan lebih boros atau lebih
 * hemat dari minggu lalu" — pertanyaan yang tidak dijawab ringkasan bulanan.
 * Hari yang belum lewat digambar sebagai garis putus-putus supaya grafik tidak
 * terlihat seperti tiga hari terakhir nol rupiah. Batang bisa diketuk untuk
 * melihat nominal harinya.
 *
 * Jatah harian dihitung dari total plafon bulan ini dibagi jumlah hari dalam
 * bulan. Kalau belum ada plafon, barisnya tidak digambar — tidak ada jatah
 * yang bisa dibandingkan.
 */
export function WeekCard({
  transactions,
  monthlyLimit,
  privacy,
  now,
}: {
  transactions: Transaction[];
  monthlyLimit: number;
  privacy: boolean;
  now: Date;
}) {
  const data = useMemo(() => {
    const mon = mondayOf(now);
    const days = Array.from({ length: 7 }, (_, i) => addDays(mon, i));
    const iso = days.map(toISO);
    const lastMon = addDays(mon, -7);
    const lastIso = new Set(Array.from({ length: 7 }, (_, i) => toISO(addDays(lastMon, i))));
    const todayIndex = (now.getDay() + 6) % 7;
    const lastWeekSameSpan = new Set(
      Array.from({ length: todayIndex + 1 }, (_, i) => toISO(addDays(lastMon, i))),
    );

    const perDay = new Array(7).fill(0) as number[];
    let lastWeek = 0;
    let lastWeekToDate = 0;
    for (const t of transactions) {
      if (t.type !== "out") continue;
      const i = iso.indexOf(t.date);
      if (i >= 0) perDay[i] += t.amount;
      if (lastIso.has(t.date)) lastWeek += t.amount;
      if (lastWeekSameSpan.has(t.date)) lastWeekToDate += t.amount;
    }
    const total = perDay.reduce((a, b) => a + b, 0);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return {
      perDay,
      total,
      lastWeek,
      // Dibandingkan dengan rentang yang sama minggu lalu (Senin s.d. hari
      // ini), bukan seminggu penuh: hari Selasa tidak adil dibandingkan
      // dengan tujuh hari utuh.
      delta: total - lastWeekToDate,
      todayIndex,
      range: `${shortDate(days[0])} – ${shortDate(days[6])}`,
      daily: monthlyLimit > 0 ? monthlyLimit / daysInMonth : 0,
    };
  }, [transactions, monthlyLimit, now]);

  const [sel, setSel] = useState<number | null>(null);
  const DAY_LABELS = weekdayShorts();
  const barsRef = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...data.perDay.slice(0, data.todayIndex + 1));
  const today = data.perDay[data.todayIndex];
  const pct = data.daily ? today / data.daily : 0;
  const money = (v: number) => (privacy ? MASK : formatIDR(v));

  return (
    <Card className="dp-rise p-4 [--i:2] sm:p-5" as="section">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13px] font-medium text-ink-muted">{tr("Pengeluaran minggu ini")}</h2>
        <span className="text-xs text-ink-muted">{data.range}</span>
      </div>
      <p className="mt-1.5 text-[22px] font-bold tracking-tight text-ink tabular-nums">{money(data.total)}</p>
      <p
        className="mt-0.5 text-xs font-semibold"
        style={{ color: data.delta > 0 ? "var(--danger)" : "var(--success)" }}
      >
        {data.lastWeek === 0 && data.total === 0
          ? tr("Belum ada pengeluaran minggu ini")
          : privacy
            ? data.delta > 0
              ? tr("Lebih banyak dari minggu lalu")
              : tr("Lebih hemat dari minggu lalu")
            : tr("{v0} {v1} dari minggu lalu", { v0: data.delta > 0 ? tr("Naik") : tr("Turun"), v1: formatIDR(Math.abs(data.delta)) })}
      </p>

      <div
        ref={barsRef}
        className="relative mt-4 grid h-[120px] grid-cols-7 items-end gap-2"
        role="group"
        aria-label={tr("Pengeluaran per hari minggu ini")}
      >
        {data.perDay.map((v, i) => {
          const future = i > data.todayIndex;
          const isToday = i === data.todayIndex;
          const h = future ? 0 : Math.max(0.04, v / max);
          return (
            <button
              key={i}
              type="button"
              disabled={future}
              onClick={() => setSel(sel === i ? null : i)}
              aria-pressed={sel === i}
              aria-label={`${DAY_LABELS[i]}${future ? ", belum" : `, ${money(v)}`}`}
              className="group flex h-full cursor-pointer flex-col items-center gap-1.5 disabled:cursor-default"
            >
              <span className="relative flex w-full max-w-[30px] flex-1 items-end">
                {future ? (
                  <span className="mt-auto block h-[22px] w-full rounded-[9px] border-[1.5px] border-dashed border-line" />
                ) : (
                  <span
                    className={cn(
                      "dp-week-bar block h-full w-full origin-bottom rounded-[9px]",
                      sel === i ? "bg-ink" : isToday ? "bg-brand" : "bg-brand-tint",
                    )}
                    style={{ transform: `scaleY(${h})`, ["--i" as string]: i }}
                  />
                )}
                {sel === i ? (
                  <span
                    className="absolute left-1/2 z-[1] -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs font-semibold text-bg"
                    style={{ bottom: `calc(${h * 100}% + 6px)` }}
                  >
                    {money(v)}
                  </span>
                ) : null}
              </span>
              <span className={cn("text-xs", isToday ? "font-bold text-ink" : "text-ink-muted")}>
                {DAY_LABELS[i]}
              </span>
            </button>
          );
        })}
      </div>

      {data.daily > 0 ? (
        <div className="mt-4">
          <div className="flex justify-between gap-3 text-xs text-ink-muted">
            <span>
              {tr("Hari ini {v0} dari jatah {v1}", {
                v0: money(today),
                v1: privacy ? "••••" : formatIDR(Math.round(data.daily / 1000) * 1000),
              })}
            </span>
            <span className="font-semibold text-ink">{Math.round(pct * 100)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <span
              className="dp-week-prog block h-full origin-left rounded-full"
              style={{
                transform: `scaleX(${Math.min(1, pct)})`,
                background: pct > 1 ? "var(--danger)" : "var(--brand)",
              }}
            />
          </div>
        </div>
      ) : null}
    </Card>
  );
}
