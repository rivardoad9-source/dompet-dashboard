"use client";

import { Download, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { getCategory } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatIDR, monthKey, monthLabel, monthShort } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { TxType } from "@/lib/types";
import { ExportSheet } from "@/components/export/ExportSheet";
import { GroupedTransactionList } from "@/components/transaction/TransactionList";
import { Skeleton } from "@/components/ui/Feedback";
import { tr } from "@/lib/i18n";

type TypeFilter = "all" | TxType;

export default function RiwayatPage() {
  return (
    <Suspense fallback={<HistorySkeleton />}>
      <HistoryView />
    </Suspense>
  );
}

/**
 * Riwayat: satu pencarian, chip bulan, filter jenis, total dalam satu baris,
 * lalu daftar per hari. Bilah filter menempel di atas saat digulir.
 */
function HistoryView() {
  const params = useSearchParams();
  const { state, hydrated } = useStore();
  const current = monthKey(new Date());

  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [key, setKey] = useState<string>(current);
  const [type, setType] = useState<TypeFilter>(() => {
    const initial = params.get("type");
    return initial === "in" || initial === "out" ? initial : "all";
  });
  const [exporting, setExporting] = useState(false);

  const months = useMemo(
    () => [...new Set([current, ...state.transactions.map((t) => t.date.slice(0, 7))])].sort().reverse(),
    [state.transactions, current],
  );

  const inMonth = useMemo(
    () => (key === "all" ? state.transactions : state.transactions.filter((t) => t.date.startsWith(key))),
    [state.transactions, key],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inMonth
      .filter((t) => (type === "all" ? true : t.type === type))
      .filter((t) => (q ? `${t.note} ${getCategory(t.categoryId).label}`.toLowerCase().includes(q) : true))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [inMonth, type, query]);

  const totals = useMemo(() => {
    const income = inMonth.reduce((s, t) => (t.type === "in" ? s + t.amount : s), 0);
    const expense = inMonth.reduce((s, t) => (t.type === "out" ? s + t.amount : s), 0);
    return { income, expense, net: income - expense };
  }, [inMonth]);

  if (!hydrated) return <HistorySkeleton />;
  const { privacy } = state.settings;
  const money = (n: number) => (privacy ? "Rp ••••" : formatIDR(Math.round(n)));
  const thisYear = new Date().getFullYear();

  return (
    <div className="mx-auto max-w-[640px]">
      <div className="zw-fbar">
        <div className="flex gap-2">
          <label className="zw-search flex-1">
            <Search className="size-[18px] shrink-0 text-ink-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Cari catatan atau kategori")}
              aria-label={tr("Cari transaksi")}
              className="min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-faint focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => setExporting(true)}
            aria-label={tr("Ekspor")}
            className="zw-search grid w-[46px] shrink-0 place-items-center px-0 text-ink"
          >
            <Download className="size-[19px]" />
          </button>
        </div>

        <div className="dp-no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4 pb-0.5" role="radiogroup" aria-label={tr("Bulan")}>
          {months.map((k) => {
            const [y, m] = k.split("-").map(Number);
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={key === k}
                onClick={() => setKey(k)}
                className={cn("zw-chip", key === k && "zw-chip-on")}
              >
                {monthShort(m - 1)}
                {y !== thisYear ? ` ${y}` : ""}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={key === "all"}
            onClick={() => setKey("all")}
            className={cn("zw-chip", key === "all" && "zw-chip-on")}
          >
            {tr("Semua")}
          </button>
        </div>

        <div className="mt-2.5 flex rounded-[14px] bg-surface-2 p-[3px]" role="radiogroup" aria-label={tr("Tipe transaksi")}>
          {(
            [
              ["all", tr("Semua")],
              ["in", tr("Uang masuk")],
              ["out", tr("Uang keluar")],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={type === v}
              onClick={() => setType(v)}
              className={cn(
                "h-[34px] flex-1 rounded-[11px] text-[13px] font-semibold transition-colors",
                type === v ? "bg-surface text-ink shadow-soft" : "text-ink-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-1 mt-4 grid grid-cols-3 gap-2.5 text-[13px] text-ink-muted">
        <span className="min-w-0">
          {tr("Uang masuk")}
          <b className="block truncate text-[15px] tabular-nums text-success">+{money(totals.income)}</b>
        </span>
        <span className="min-w-0">
          {tr("Uang keluar")}
          <b className="block truncate text-[15px] tabular-nums text-ink">−{money(totals.expense)}</b>
        </span>
        <span className="min-w-0">
          {tr("Sisa")}
          <b className={cn("block truncate text-[15px] tabular-nums", totals.net < 0 ? "text-danger" : "text-ink")}>
            {totals.net < 0 ? "−" : ""}
            {money(Math.abs(totals.net))}
          </b>
        </span>
      </div>

      <div className="mt-2">
        <GroupedTransactionList transactions={filtered} privacy={privacy} />
      </div>

      <ExportSheet
        open={exporting}
        onClose={() => setExporting(false)}
        transactions={filtered}
        monthKey={key === "all" ? current : key}
        scopeLabel={key === "all" ? tr("Semua bulan") : monthLabel(key)}
      />
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div className="mx-auto max-w-[640px] space-y-3">
      <Skeleton className="h-12 rounded-2xl" />
      <Skeleton className="h-9 w-48 rounded-full" />
      <Skeleton className="h-96 rounded-card" />
    </div>
  );
}
