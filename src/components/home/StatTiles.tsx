"use client";

import { CalendarDays, ChevronRight, Flame, ShieldCheck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { formatCompact, STATUS_META } from "@/lib/format";
import type { BudgetSummary } from "@/lib/stats";
import { DeltaBadge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { OverflowBar } from "@/components/ui/Progress";
import { tr } from "@/lib/i18n";

/**
 * Tiap kartu metrik adalah pintu ke halaman yang bisa menindaklanjutinya.
 *
 * Angka tanpa tindak lanjut membuat orang mengetuknya lalu tidak terjadi
 * apa-apa — dan itu terbaca sebagai aplikasi yang rusak, bukan sebagai
 * keputusan desain. Panah kecil di pojok adalah tanda bahwa kartunya hidup.
 */
function Tile({
  icon: Icon,
  label,
  value,
  hint,
  colorVar,
  badge,
  href,
  goesTo,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hint: string;
  colorVar: string;
  badge?: React.ReactNode;
  href: string;
  /** Dibacakan pembaca layar: ke mana kartu ini membawa. */
  goesTo: string;
}) {
  return (
    <Card className="dp-rise p-0 [--i:5]">
      <Link
        href={href}
        aria-label={`${label} ${value}. ${goesTo}`}
        className="group block rounded-card p-4 transition-colors duration-200 hover:bg-surface-2 active:scale-[0.99]"
      >
        <div className="flex items-start justify-between gap-2">
          <span
            className="grid size-9 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-105"
            style={{
              background: `color-mix(in oklab, var(${colorVar}) 15%, var(--surface))`,
              color: `var(${colorVar})`,
            }}
          >
            <Icon className="size-[18px]" />
          </span>
          {badge ?? (
            <ChevronRight
              aria-hidden
              className="size-4 text-ink-faint transition-transform duration-200 group-hover:translate-x-0.5"
            />
          )}
        </div>
        <p className="mt-3 flex items-center gap-1 truncate text-xs font-bold text-ink-muted">
          {label}
        </p>
        <p className="mt-0.5 truncate text-xl font-bold tracking-tight text-ink">{value}</p>
        <p className="mt-1 truncate text-xs text-ink-faint">{hint}</p>
      </Link>
    </Card>
  );
}

/**
 * Ringkasan Metrik (PRD §3A).
 *
 * Satu bar anggaran yang menggabungkan realisasi dan plafon, lalu dua kartu
 * yang menerjemahkan sisanya menjadi rencana: berapa yang masih aman, dan
 * berapa jatah per hari sampai bulan berakhir.
 */
export function StatTiles({
  summary,
  expenseDelta,
  daysLeft,
  privacy,
}: {
  summary: BudgetSummary;
  expenseDelta: number | null;
  daysLeft: number;
  privacy: boolean;
}) {
  const safeRemaining = Math.max(0, summary.remaining);
  const txCount = summary.rows.reduce((s, r) => s + r.txCount, 0);
  const perDay = daysLeft > 0 ? safeRemaining / daysLeft : safeRemaining;
  const mask = (n: number) => (privacy ? "••••" : formatCompact(n));

  return (
    <div className="space-y-3">
      {/*
        Realisasi dan plafon dulunya dua kartu terpisah — dua angka telanjang
        yang harus dibandingkan sendiri di kepala. Satu bar menyampaikan
        hubungan keduanya tanpa pembacanya perlu berhitung.
      */}
      <Card className="dp-rise p-0 [--i:5]">
        <Link
          href="/anggaran"
          aria-label={tr("Terpakai {v0} dari plafon {v1}, {v2} persen. Buka Anggaran untuk mengubah plafon.", { v0: mask(summary.spent), v1: mask(summary.limit), v2: Math.round(summary.pct) })}
          className="group block rounded-card p-4 transition-colors duration-200 hover:bg-surface-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span
                className="grid size-9 place-items-center rounded-xl transition-transform duration-200 group-hover:scale-105"
                style={{
                  background: "color-mix(in oklab, var(--brand) 15%, var(--surface))",
                  color: "var(--brand)",
                }}
              >
                <Flame className="size-[18px]" />
              </span>
              <span className="text-xs font-bold text-ink-muted">
                {tr("Anggaran bulan ini")}
              </span>
            </span>
            <DeltaBadge value={expenseDelta} invert />
          </div>

          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-ink">
              {mask(summary.spent)}
            </span>
            <span className="text-sm font-semibold text-ink-faint">
              / {mask(summary.limit)}
            </span>
            <span
              className="ml-auto text-xs font-bold tabular-nums"
              style={{ color: `var(${STATUS_META[summary.status].colorVar})` }}
            >
              {Math.round(summary.pct)}%
            </span>
          </div>

          {/* OverflowBar, bukan ProgressBar: plafon yang terlampaui justru
              keadaan yang paling perlu terlihat, bukan dipatok di 100%. */}
          <OverflowBar
            value={summary.pct}
            colorVar={STATUS_META[summary.status].colorVar}
            height={10}
            className="mt-2.5"
          />

          <p className="mt-2 flex items-center gap-1 text-xs text-ink-faint">
            {tr("{v0} transaksi · {v1} kategori aktif", { v0: txCount, v1: summary.rows.length })}
            <ChevronRight
              aria-hidden
              className="ml-auto size-4 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </p>
        </Link>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Tile
          icon={ShieldCheck}
          label={tr("Sisa aman")}
          value={mask(safeRemaining)}
          hint={summary.remaining < 0 ? tr("Lewat {v0}", { v0: mask(-summary.remaining) }) : tr("Masih dalam batas")}
          colorVar={summary.remaining < 0 ? "--danger" : "--success"}
          href="/anggaran"
          goesTo={tr("Buka Anggaran untuk melihat rinciannya")}
        />
        <Tile
          icon={CalendarDays}
          label={tr("Jatah harian")}
          value={mask(perDay)}
          hint={daysLeft > 0 ? tr("Sisa {v0} hari bulan ini", { v0: daysLeft }) : tr("Bulan sudah selesai")}
          colorVar="--cat-6"
          href="/anggaran"
          goesTo={tr("Buka Anggaran untuk menyesuaikan plafon")}
        />
      </div>
    </div>
  );
}
