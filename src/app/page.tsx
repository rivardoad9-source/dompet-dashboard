"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { pastMonths, trackedBills } from "@/lib/bills";
import { getCategory } from "@/lib/categories";
import { formatIDR, monthName, plain, shiftDay, tiny, toISO } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { dateLocale, tr } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { billWhen } from "@/components/horizon/billText";
import { Ground } from "@/components/horizon/Ground";
import { HorizonHero } from "@/components/horizon/HorizonHero";
import { Question } from "@/components/horizon/Question";
import { newestFirst, TxRows } from "@/components/horizon/TxRows";
import { useFlip } from "@/components/horizon/useFlip";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { RecapStory } from "@/components/recap/RecapStory";
import { Skeleton } from "@/components/ui/Feedback";

/**
 * Beranda: cakrawala bulan ini, satu pertanyaan, tagihan
 * berikutnya, tujuh hari terakhir, catatan tiga hari terakhir, dan ke mana
 * uangnya pergi sebagai dasar halaman.
 */
export default function BerandaPage() {
  const { state, hydrated } = useStore();
  const now = useToday();
  const below = useRef<HTMLDivElement>(null);
  useFlip(below, state);

  if (!hydrated) return <HomeSkeleton />;
  const { privacy } = state.settings;

  return (
    <div className="mx-auto max-w-[560px]">
      <HorizonHero now={now} />
      <div ref={below}>
        <Question now={now} />
        {state.transactions.length ? (
          <div data-flip="rest">
            <RecapReady now={now} />
            <NextBill now={now} />
            <Week now={now} />
            <Latest privacy={privacy} />
            <Ground now={now} />
          </div>
        ) : (
          <FirstRecord />
        )}
      </div>
    </div>
  );
}

/** Pengguna baru: satu ajakan, tanpa isian apa pun. */
function FirstRecord() {
  const sheet = useTransactionSheet();
  return (
    <div className="hz-empty">
      <b>{tr("Belum ada catatan")}</b>
      {tr("Catat belanja pertamamu, atau ketuk Lumi dan ceritakan saja.")}
      <button type="button" className="hz-bt mx-auto mt-4" data-pri onClick={() => sheet.open()}>
        {tr("Catat yang pertama")}
      </button>
    </div>
  );
}

function NextBill({ now }: { now: Date }) {
  const { state } = useStore();
  const bill = useMemo(() => trackedBills(state, now).find((b) => !b.paid), [state, now]);
  if (!bill) return null;
  const cat = getCategory(bill.categoryId);
  const Icon = cat.icon;
  return (
    <Link href="/tagihan" className="hz-next">
      <Icon aria-hidden className="size-5 shrink-0" style={{ color: `var(${cat.colorVar})` }} />
      <span className="min-w-0 flex-1 font-medium">
        {bill.name} <small>{billWhen(bill)}</small>
      </span>
      <b className="font-semibold tabular-nums">{plain(bill.amount, state.settings.privacy)}</b>
    </Link>
  );
}

function Week({ now }: { now: Date }) {
  const { state } = useStore();
  const { privacy } = state.settings;
  const today = toISO(now);
  const days = useMemo(() => {
    const keys = Array.from({ length: 7 }, (_, i) => shiftDay(today, i - 6));
    const sums = new Map(keys.map((k) => [k, 0]));
    for (const t of state.transactions) if (t.type === "out" && sums.has(t.date)) sums.set(t.date, sums.get(t.date)! + t.amount);
    return [...sums];
  }, [state.transactions, today]);
  const max = Math.max(1, ...days.map((d) => d[1]));
  const total = days.reduce((s, d) => s + d[1], 0);
  return (
    <section className="hz-blk">
      <div className="hz-bh">
        <h2>{tr("7 hari terakhir")}</h2>
        <span className="text-[15px] font-semibold tabular-nums text-ink">{privacy ? "Rp •••••" : formatIDR(total)}</span>
      </div>
      <div className="hz-week">
        {days.map(([k, v], i) => {
          const d = new Date(`${k}T00:00:00`);
          return (
            <Link
              key={k}
              href={`/riwayat?day=${k}`}
              data-on={k === today || undefined}
              aria-label={`${d.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })}, ${privacy ? tr("disembunyikan") : formatIDR(v)}`}
            >
              <span className="tabular-nums">{v ? tiny(v, privacy) : ""}</span>
              <i className="hz-grow" style={{ ["--i" as string]: i * 3, height: Math.max(3, Math.sqrt(v / max) * 46) }} />
              <span>{d.toLocaleDateString(dateLocale(), { weekday: "narrow" })}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function Latest({ privacy }: { privacy: boolean }) {
  const { state } = useStore();
  const list = useMemo(() => {
    const dates = new Set<string>();
    const out = [];
    for (const t of [...state.transactions].sort(newestFirst)) {
      dates.add(t.date);
      if (dates.size > 3) break;
      out.push(t);
    }
    return out;
  }, [state.transactions]);
  return (
    <section className="hz-blk">
      <div className="hz-bh">
        <h2>{tr("Terbaru")}</h2>
        <Link href="/riwayat" className="hz-lk">
          {tr("Semua riwayat")}
        </Link>
      </div>
      <TxRows list={list} privacy={privacy} />
    </section>
  );
}

/** Rekap bulan lalu, hanya di minggu pertama bulan baru. */
function RecapReady({ now }: { now: Date }) {
  const { state } = useStore();
  const [from, setFrom] = useState<HTMLElement | null>(null);
  const last = useMemo(() => pastMonths(state.transactions, now)[0], [state.transactions, now]);
  const prev = toISO(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  if (now.getDate() > 7 || last !== prev) return null;
  return (
    <>
      <button type="button" className="hz-skybg mt-[22px] flex w-full items-center gap-3 rounded-[18px] p-4 text-left text-ink" onClick={(e) => setFrom(e.currentTarget)}>
        <span className="min-w-0 flex-1">
          <b className="block text-[15px] font-semibold">{tr("Rekap {v0} sudah siap", { v0: monthName(Number(last.slice(5, 7)) - 1) })}</b>
          <span className="block text-[13px] text-[var(--sky-ink)]">{tr("Lihat bentuk bulanmu")}</span>
        </span>
        <ChevronRight aria-hidden className="size-5" />
      </button>
      {from ? <RecapStory monthKey={last} from={from} onClose={() => setFrom(null)} /> : null}
    </>
  );
}

function HomeSkeleton() {
  return (
    <div className="mx-auto max-w-[560px]">
      <div className="hz-sky" style={{ height: "calc(var(--bar-h) + 270px)" }} />
      <Skeleton className="mt-6 h-24 rounded-[18px]" />
      <Skeleton className="mt-4 h-28 rounded-[18px]" />
      <Skeleton className="mt-4 h-40 rounded-[18px]" />
    </div>
  );
}
