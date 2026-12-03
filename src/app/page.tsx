"use client";

import { Activity, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { monthKey, monthLabel, recentMonthKeys, shiftMonth } from "@/lib/format";
import { useCurrentMonth } from "@/lib/hooks";
import {
  budgetSummary,
  categoryBreakdown,
  dailyBurn,
  dailySummary,
  deltaVsPrevious,
  liquidBalance,
  monthlyTrend,
  monthTotals,
  totalSaved,
} from "@/lib/stats";
import { actions, useStore } from "@/lib/store";
import { BurnChart, CashflowChart, ExpenseBarChart, NetBarChart } from "@/components/charts/LazyCharts";
import { BalanceHero } from "@/components/home/BalanceHero";
import { BudgetOverviewCard } from "@/components/home/BudgetOverviewCard";
import { DailyCalendar } from "@/components/home/DailyCalendar";
import { GoalsPreviewCard } from "@/components/home/GoalsPreviewCard";
import { RecentActivityCard } from "@/components/home/RecentActivityCard";
import { WeekCard } from "@/components/home/WeekCard";
import { StatTiles } from "@/components/home/StatTiles";
import { DeltaBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CardSkeleton, Skeleton } from "@/components/ui/Feedback";
import { MonthPicker } from "@/components/ui/MonthPicker";
import { Segmented } from "@/components/ui/Segmented";
import { tr } from "@/lib/i18n";

export default function BerandaPage() {
  const { state, hydrated } = useStore();
  const [key, setKey] = useCurrentMonth();

  const data = useMemo(() => {
    const summary = budgetSummary(state.transactions, state.budgets, key);
    const totals = monthTotals(state.transactions, key);
    const trend = monthlyTrend(state.transactions, recentMonthKeys(6, new Date(`${key}-01T00:00:00`)));
    const burn = dailyBurn(state.transactions, key);
    const breakdown = categoryBreakdown(state.transactions, key);
    const days = dailySummary(state.transactions, key);
    const expenseDelta = deltaVsPrevious(state.transactions, key, shiftMonth(key, -1), "out");

    const now = new Date();
    const isCurrent = key === monthKey(now);
    const [y, m] = key.split("-").map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const daysLeft = isCurrent ? Math.max(0, daysInMonth - now.getDate()) : 0;

    // Kalimat pembanding: rata-rata lima bulan sebelumnya sebagai acuan, bukan
    // cuma bulan lalu — satu bulan yang kebetulan sepi membuat perbandingannya
    // menyesatkan.
    const past = trend.slice(0, -1).filter((t) => t.expense > 0);
    const average = past.length ? past.reduce((s, t) => s + t.expense, 0) / past.length : 0;
    const current = totals.expense;
    const compareText = !average
      ? tr("Belum ada bulan pembanding. Grafik ini akan berisi begitu kamu punya riwayat lebih panjang.")
      : current > average
        ? tr("Bulan ini {v0}% di atas rata-rata {v1} bulan sebelumnya.", { v0: Math.round(((current - average) / average) * 100), v1: past.length })
        : tr("Bulan ini {v0}% di bawah rata-rata {v1} bulan sebelumnya.", { v0: Math.round(((average - current) / average) * 100), v1: past.length });

    // Plafon bulan berjalan, bukan bulan yang dipilih: kartu minggu ini selalu
    // tentang minggu ini, apa pun bulan yang sedang dibuka di pemilih.
    const currentLimit = budgetSummary(state.transactions, state.budgets, monthKey(now)).limit;

    return {
      summary,
      now,
      currentLimit,
      totals,
      trend,
      burn,
      breakdown,
      days,
      expenseDelta,
      compareText,
      daysLeft,
      balance: liquidBalance(state),
      saved: totalSaved(state.goals),
      savingMonths: trend.filter((t) => t.net > 0).length,
    };
  }, [state, key]);

  if (!hydrated) return <HomeSkeleton />;

  const { privacy, heroMetric, homeChart } = state.settings;
  const banding = homeChart === "banding";
  const kalender = homeChart === "kalender";

  return (
    /*
     * Urutan di ponsel mengikuti pertanyaan yang muncul saat membuka aplikasi:
     * sisa uangku berapa, minggu ini sudah keluar berapa, anggaran mana yang
     * menipis, dan apa saja yang baru dicatat. Analisis yang lebih dalam
     * (laju, arus kas, sisa per bulan) menyusul di bawah.
     *
     * Di layar lebar kolom kanan memuat anggaran dan transaksi terakhir di
     * samping kartu saldo; wadahnya ditempatkan eksplisit di baris pertama
     * grid sehingga urutan DOM tetap urutan ponsel.
     */
    <div className="space-y-4 lg:space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:gap-5 xl:grid-cols-12">
        <div className="space-y-4 lg:space-y-5 xl:col-span-8">
          <BalanceHero
            balance={data.balance}
            saved={data.saved}
            totals={data.totals}
            summary={data.summary}
            metric={heroMetric}
            monthKey={key}
            privacy={privacy}
          />
          <div className="dp-rise flex items-center justify-between gap-3 [--i:1]">
            <p className="text-[13px] font-semibold text-ink-muted">
              {tr("Ringkasan")} <span className="text-ink">{monthLabel(key)}</span>
            </p>
            <MonthPicker value={key} onChange={setKey} compact />
          </div>
          <WeekCard
            transactions={state.transactions}
            monthlyLimit={data.currentLimit}
            privacy={privacy}
            now={data.now}
          />
        </div>

        <div className="space-y-4 lg:space-y-5 xl:col-span-4 xl:col-start-9 xl:row-span-2 xl:row-start-1">
          <BudgetOverviewCard summary={data.summary} monthKey={key} privacy={privacy} />
          <RecentActivityCard transactions={state.transactions} privacy={privacy} />
        </div>

        <div className="space-y-4 lg:space-y-5 xl:col-span-8 xl:col-start-1">
          <StatTiles
            summary={data.summary}
            expenseDelta={data.expenseDelta}
            daysLeft={data.daysLeft}
            privacy={privacy}
          />

          {/* Tiga pertanyaan serumpun, satu kartu: "apakah saya belanja terlalu
              cepat bulan ini", "apakah bulan ini memang lebih boros dari
              biasanya", dan "hari apa saja uangnya keluar". Pilihannya
              tersimpan, jadi tiap orang menetap di miliknya. */}
          <Card>
            <CardHeader
              title={
                kalender ? tr("Kalender Harian") : banding ? tr("Perbandingan Bulanan") : tr("Laju Pengeluaran")
              }
              subtitle={
                kalender
                  ? tr("Ketuk tanggal untuk melihat rinciannya")
                  : banding
                    ? tr("Pengeluaran 6 bulan terakhir")
                    : tr("Kumulatif {v0} vs laju ideal", { v0: monthLabel(key, true) })
              }
              action={
                kalender ? null : banding ? (
                  <DeltaBadge value={data.expenseDelta} invert />
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs font-bold"
                    style={{
                      color: data.summary.pct > 100 ? "var(--danger)" : "var(--success)",
                      background:
                        data.summary.pct > 100 ? "var(--danger-soft)" : "var(--success-soft)",
                    }}
                  >
                    <TrendingUp className="size-3" />
                    {Math.round(data.summary.pct)}%
                  </span>
                )
              }
            />
            <CardBody className="pt-2">
              <Segmented
                name={tr("Tampilan grafik")}
                size="sm"
                value={homeChart}
                onChange={(homeChart) => actions.setSettings({ homeChart })}
                options={[
                  { value: "laju", label: tr("Laju") },
                  { value: "banding", label: tr("Banding") },
                  { value: "kalender", label: tr("Kalender") },
                ]}
                className="mb-4"
              />

              {kalender ? (
                <DailyCalendar
                  days={data.days}
                  transactions={state.transactions}
                  monthKey={key}
                  privacy={privacy}
                />
              ) : banding ? (
                <>
                  <ExpenseBarChart data={data.trend} activeKey={key} privacy={privacy} />
                  <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                    <Activity className="mt-0.5 size-3.5 shrink-0 text-ink-faint" />
                    {data.compareText}
                  </p>
                </>
              ) : (
                <>
                  <BurnChart data={data.burn} limit={data.summary.limit} privacy={privacy} />
                  <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink-muted">
                    <Activity className="mt-0.5 size-3.5 shrink-0 text-ink-faint" />
                    {tr("Garis putus-putus adalah laju ideal. Kalau garis solid ada di atasnya, kamu belanja lebih cepat dari plafon bulan ini.")}
                  </p>
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* --- Tren --- */}
      <div className="grid grid-cols-12 gap-4 lg:gap-5">
        <Card className="col-span-12 xl:col-span-7">
          <CardHeader
            title={tr("Arus Kas 6 Bulan")}
            subtitle={tr("Pemasukan vs pengeluaran")}
            action={
              <span className="hidden items-center gap-3 text-xs font-semibold text-ink-muted sm:flex">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: "var(--success)" }} />
                  {tr("Masuk")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: "var(--brand)" }} />
                  {tr("Keluar")}
                </span>
              </span>
            }
          />
          <CardBody className="pt-2">
            <CashflowChart data={data.trend} privacy={privacy} />
          </CardBody>
        </Card>

        <Card className="col-span-12 xl:col-span-5">
          <CardHeader
            title={tr("Sisa per Bulan")}
            subtitle={tr("Pemasukan dikurangi pengeluaran")}
            action={
              <span className="text-xs font-semibold text-ink-muted">
                {tr("{v0} dari {v1} bulan surplus", { v0: data.savingMonths, v1: data.trend.length })}
              </span>
            }
          />
          <CardBody className="pt-2">
            <NetBarChart data={data.trend} privacy={privacy} height={240} />
          </CardBody>
        </Card>
      </div>

      <GoalsPreviewCard goals={state.goals} privacy={privacy} />
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-4 lg:space-y-5">
      <Skeleton className="h-6 w-40" />
      <div className="grid grid-cols-12 gap-4 lg:gap-5">
        <div className="col-span-12 space-y-4 xl:col-span-8">
          <Skeleton className="h-52 rounded-card" />
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-32 rounded-card" />
            ))}
          </div>
        </div>
        <div className="col-span-12 xl:col-span-4">
          <Skeleton className="h-[460px] rounded-card" />
        </div>
      </div>
      <div className="grid grid-cols-12 gap-4 lg:gap-5">
        <CardSkeleton className="col-span-12 xl:col-span-7" lines={6} />
        <CardSkeleton className="col-span-12 xl:col-span-5" lines={6} />
      </div>
    </div>
  );
}
