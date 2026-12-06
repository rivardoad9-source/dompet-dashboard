"use client";

import { useMemo } from "react";
import { monthKey } from "@/lib/format";
import { liquidBalance, monthTotals, totalSaved } from "@/lib/stats";
import { useStore } from "@/lib/store";
import { BalanceHero } from "@/components/home/BalanceHero";
import { RecentActivityCard } from "@/components/home/RecentActivityCard";
import { WeekCard } from "@/components/home/WeekCard";
import { NextBillCard, RecapBanner, SafeCard } from "@/components/home/ZCards";
import { Skeleton } from "@/components/ui/Feedback";

/**
 * Beranda ZWallet, dari atas ke bawah: saldo, rekap bulan lalu (minggu
 * pertama saja), aman dipakai hari ini, belanja minggu ini, tagihan
 * berikutnya, transaksi terakhir. Setiap kartu menjawab satu pertanyaan.
 */
export default function BerandaPage() {
  const { state, hydrated } = useStore();
  const now = useMemo(() => new Date(), []);
  const key = monthKey(now);
  const totals = useMemo(() => monthTotals(state.transactions, key), [state.transactions, key]);
  const balance = useMemo(() => liquidBalance(state), [state]);

  if (!hydrated) return <HomeSkeleton />;
  const { privacy } = state.settings;

  return (
    <div className="mx-auto max-w-[560px] xl:max-w-none">
      <div className="xl:grid xl:grid-cols-12 xl:gap-5">
        <div className="xl:col-span-7">
          <BalanceHero
            balance={balance} totals={totals} monthKey={key} privacy={privacy}
            metric={state.settings.heroMetric}
            setAside={totalSaved(state.goals)}
          />
          <div className="dp-rise [--i:1]">
            <RecapBanner />
          </div>
          <div className="dp-rise [--i:2]">
            <SafeCard />
          </div>
          <div className="dp-rise mt-3.5 [--i:3]">
            <WeekCard transactions={state.transactions} monthlyLimit={0} privacy={privacy} now={now} />
          </div>
          <div className="dp-rise [--i:4]">
            <NextBillCard />
          </div>
        </div>
        <div className="mt-6 xl:col-span-5 xl:mt-0">
          <RecentActivityCard transactions={state.transactions} privacy={privacy} />
        </div>
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-[560px] space-y-3.5">
      <Skeleton className="h-40 rounded-card" />
      <Skeleton className="h-28 rounded-card" />
      <Skeleton className="h-56 rounded-card" />
      <Skeleton className="h-16 rounded-card" />
    </div>
  );
}
