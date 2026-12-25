"use client";

import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { startTransition, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getCategory } from "@/lib/categories";
import { formatIDR, monthLabel, monthName, toISO } from "@/lib/format";
import { revealNav } from "@/lib/hero-bus";
import { useReducedMotion, useToday } from "@/lib/hooks";
import { SPRING, spendPerDay } from "@/lib/horizon";
import { tr } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Transaction, TxType } from "@/lib/types";
import { ExportSheet } from "@/components/export/ExportSheet";
import { newestFirst, TxRows } from "@/components/horizon/TxRows";
import { lens } from "@/lib/glass";
import { TopAction } from "@/components/shell/TopAction";
import { Skeleton } from "@/components/ui/Feedback";

const PAGE = 80;
const TIP_KEY = "dompet.tip.swipe";

export default function RiwayatPage() {
  return (
    <Suspense fallback={<HistorySkeleton />}>
      <HistoryView />
    </Suspense>
  );
}

const sum = (xs: Transaction[]) => xs.reduce((s, t) => s + t.amount, 0);
const tipSeen = () => {
  try {
    return window.localStorage.getItem(TIP_KEY) !== null;
  } catch {
    return true;
  }
};

/**
 * Riwayat satu bulan. Kotak Keluar dan Masuk sekaligus filter, batang harian
 * sekaligus alat lompat tanggal, dan pencarian menyapu semua bulan.
 */
function HistoryView() {
  const params = useSearchParams();
  const { state, hydrated } = useStore();
  const now = useToday();
  const today = toISO(now);
  const current = today.slice(0, 7);
  const wantedDay = params.get("day");

  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [picked, setPicked] = useState<string | null>(() => (wantedDay && /^\d{4}-\d{2}-\d{2}$/.test(wantedDay) ? wantedDay.slice(0, 7) : null));
  const key = picked ?? current;
  const [type, setType] = useState<TxType | null>(() => {
    const initial = params.get("type");
    return initial === "in" || initial === "out" ? initial : null;
  });
  const [exporting, setExporting] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [tip, setTip] = useState(() => typeof window !== "undefined" && !tipSeen());
  const [marked, setMarked] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const q = query.trim().toLowerCase();
  const months = useMemo(
    () => [...new Set([current, ...state.transactions.map((t) => t.date.slice(0, 7))])].sort(),
    [state.transactions, current],
  );
  const at = months.indexOf(key);
  const inMonth = useMemo(() => state.transactions.filter((t) => t.date.startsWith(key)), [state.transactions, key]);
  const found = useMemo(
    () =>
      (q ? state.transactions : inMonth)
        .filter((t) => !type || t.type === type)
        .filter((t) => !q || `${t.note} ${getCategory(t.categoryId).label}`.toLowerCase().includes(q))
        .sort(newestFirst),
    [state.transactions, inMonth, type, q],
  );
  const shown = useMemo(() => found.slice(0, limit), [found, limit]);
  const bars = useMemo(() => spendPerDay(inMonth, key), [inMonth, key]);
  const max = Math.max(1, ...bars);

  function jump(date: string) {
    const all = [...(listRef.current?.querySelectorAll<HTMLElement>(".hz-day") ?? [])];
    const target = all.find((s) => (s.dataset.date ?? "") <= date) ?? all[all.length - 1];
    if (!target) return;
    all.forEach((s) => s.toggleAttribute("data-mark", s === target));
    const top = target.getBoundingClientRect().top + window.scrollY - 150;
    window.scrollTo({ top, behavior: "instant" });
    // Lompatan bukan gulir turun: navigasi tidak perlu menyingkir.
    window.setTimeout(revealNav, 80);
  }

  /* Bulan baru masuk dari arah tombol yang ditekan. */
  const reduced = useReducedMotion();
  const lastKey = useRef(key);
  useLayoutEffect(() => {
    const from = key > lastKey.current ? 28 : -28;
    if (key === lastKey.current) return;
    lastKey.current = key;
    listRef.current?.animate([{ opacity: 0, transform: reduced ? "none" : `translateX(${from}px)` }, { opacity: 1, transform: "none" }], { duration: reduced ? 150 : 420, easing: SPRING });
  }, [key, reduced]);

  /* Datang dari batang di Beranda: langsung ke harinya. */
  const landed = useRef(false);
  useEffect(() => {
    if (!hydrated || landed.current || !wantedDay) return;
    landed.current = true;
    jump(wantedDay);
  }, [hydrated, wantedDay]);

  if (!hydrated) return <HistorySkeleton />;
  const { privacy } = state.settings;
  const money = (n: number) => (privacy ? "Rp •••••" : formatIDR(Math.round(n)));
  const [y, m] = key.split("-").map(Number);

  const change = (k: string | undefined) => {
    if (!k) return;
    // Boleh disela, supaya tombolnya tetap menanggapi sentuhan selagi daftarnya disusun.
    startTransition(() => {
      setPicked(k);
      setLimit(PAGE);
      setMarked(null);
    });
  };
  const aim = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const d = Math.max(1, Math.min(bars.length, Math.ceil(((e.clientX - r.left) / r.width) * bars.length)));
    const date = `${key}-${String(d).padStart(2, "0")}`;
    if (date === marked) return;
    setMarked(date);
    if (limit < found.length) setLimit(found.length);
    jump(date);
  };

  return (
    <div className="mx-auto max-w-[560px]">
      <TopAction label={tr("Ekspor")} onClick={() => setExporting(true)}>
        <Download aria-hidden className="size-5" />
      </TopAction>

      <section className="hz-sky pb-3.5">
        <div className="hz-mon">
          <button ref={lens} type="button" className="hz-ib zg" disabled={at <= 0} aria-label={tr("Bulan sebelumnya")} onClick={() => change(months[at - 1])}>
            <ChevronLeft aria-hidden className="size-[22px]" />
          </button>
          <b aria-live="polite">{y === now.getFullYear() ? monthName(m - 1) : monthLabel(key)}</b>
          <button ref={lens} type="button" className="hz-ib zg" disabled={at >= months.length - 1} aria-label={tr("Bulan berikutnya")} onClick={() => change(months[at + 1])}>
            <ChevronRight aria-hidden className="size-[22px]" />
          </button>
        </div>
        <div className="hz-io">
          {(
            [
              ["out", tr("Uang keluar")],
              ["in", tr("Uang masuk")],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={type === k} onClick={() => setType(type === k ? null : k)}>
              {label}
              <b className="tabular-nums">{money(sum(inMonth.filter((t) => t.type === k)))}</b>
            </button>
          ))}
        </div>
        <div
          className="hz-dbar"
          role="img"
          aria-label={tr("Belanja per hari. Geser untuk melompat ke tanggalnya")}
          onPointerDown={(e) => {
            if (q) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            aim(e);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && aim(e)}
        >
          {bars.map((v, i) => {
            const date = `${key}-${String(i + 1).padStart(2, "0")}`;
            return (
              <i
                key={i}
                className="hz-grow"
                data-on={marked === date || undefined}
                data-future={date > today || undefined}
                style={{ ["--i" as string]: i, height: v ? 6 + Math.sqrt(v / max) * 46 : 2 }}
              />
            );
          })}
        </div>
      </section>

      <div className="hz-find">
        <label>
          <Search aria-hidden className="size-[19px] shrink-0" />
          <input
            type="search"
            value={query}
            placeholder={tr("Cari di semua bulan")}
            aria-label={tr("Cari di semua bulan")}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
          />
        </label>
      </div>
      {q && found.length ? (
        <p className="hz-tip" role="status">
          {tr("{v0} catatan, totalnya {v1}", { v0: found.length, v1: money(sum(found)) })}
        </p>
      ) : tip && found.length ? (
        <p className="hz-tip">{tr("Geser catatan ke kiri untuk menghapus, ke kanan untuk mencatatnya lagi.")}</p>
      ) : null}

      <div ref={listRef}>
        {!found.length ? (
          <div className="hz-empty">
            <b>{q ? tr("Tidak ada yang cocok") : tr("Belum ada catatan")}</b>
            {q ? tr("Coba kata yang lebih pendek, atau lepas filternya.") : tr("Catatan bulan ini muncul di sini.")}
          </div>
        ) : q ? (
          <ByMonth list={shown} all={found} year={now.getFullYear()} money={money} privacy={privacy} />
        ) : (
          <TxRows
            key={key}
            list={shown}
            privacy={privacy}
            onSwiped={() => {
              setTip(false);
              try {
                window.localStorage.setItem(TIP_KEY, "1");
              } catch {
                /* petunjuknya muncul lagi lain kali, tidak apa-apa */
              }
            }}
          />
        )}
        {shown.length < found.length ? (
          <button type="button" className="hz-bt mx-auto mt-4" onClick={() => setLimit(limit + PAGE * 2)}>
            {tr("Tampilkan lagi")}
          </button>
        ) : null}
      </div>

      <ExportSheet open={exporting} onClose={() => setExporting(false)} transactions={found} monthKey={key} scopeLabel={q ? tr("Semua bulan") : monthLabel(key)} />
    </div>
  );
}

/** Hasil pencarian lintas bulan, dengan total per bulan. */
function ByMonth({ list, all, year, money, privacy }: { list: Transaction[]; all: Transaction[]; year: number; money: (n: number) => string; privacy: boolean }) {
  const keys = [...new Set(list.map((t) => t.date.slice(0, 7)))];
  return keys.map((k) => (
    <section key={k}>
      <h2 className="hz-mh">
        <span>{k.startsWith(String(year)) ? monthName(Number(k.slice(5)) - 1) : monthLabel(k)}</span>
        <span className="tabular-nums">{money(sum(all.filter((t) => t.date.startsWith(k))))}</span>
      </h2>
      <TxRows list={list.filter((t) => t.date.startsWith(k))} privacy={privacy} />
    </section>
  ));
}

function HistorySkeleton() {
  return (
    <div className="mx-auto max-w-[560px]">
      <div className="hz-sky" style={{ height: "calc(var(--bar-h) + 185px)" }} />
      <Skeleton className="mt-4 h-11 rounded-[14px]" />
      <Skeleton className="mt-4 h-96 rounded-[18px]" />
    </div>
  );
}
