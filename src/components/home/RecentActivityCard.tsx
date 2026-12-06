"use client";

import { ArrowRight, Receipt } from "lucide-react";
import Link from "next/link";
import { formatDateHuman } from "@/lib/format";
import type { Transaction } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Feedback";
import { TransactionRow } from "@/components/transaction/TransactionList";
import { tr } from "@/lib/i18n";

/**
 * Transaksi terakhir, dikelompokkan per hari ("Hari ini", "Kemarin", …).
 * Ketuk baris untuk membuka detailnya.
 */
export function RecentActivityCard({
  transactions,
  privacy,
  limit = 6,
}: {
  transactions: Transaction[];
  privacy: boolean;
  limit?: number;
}) {
  const recent = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .slice(0, limit);

  const groups: Array<{ date: string; rows: Transaction[] }> = [];
  for (const tx of recent) {
    const last = groups[groups.length - 1];
    if (last && last.date === tx.date) last.rows.push(tx);
    else groups.push({ date: tx.date, rows: [tx] });
  }

  return (
    <section className="dp-rise" style={{ ["--i" as string]: 4 }}>
      <div className="mb-2 flex items-center justify-between gap-3 px-1">
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">{tr("Transaksi terakhir")}</h2>
        <Link
          href="/riwayat"
          className="-mr-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-brand transition-colors duration-200 hover:bg-brand-soft"
        >
          {tr("Lihat semua")}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </div>

      {groups.length ? (
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.date}>
              <h3 className="mb-1.5 px-1 text-[13px] font-semibold text-ink-muted">{formatDateHuman(g.date)}</h3>
              <Card as="div" className="p-1.5">
                <ul>
                  {g.rows.map((tx) => (
                    <li key={tx.id}>
                      <TransactionRow tx={tx} privacy={privacy} />
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          ))}
        </div>
      ) : (
        <Card as="div">
          <EmptyState
            icon={Receipt}
            title={tr("Belum ada transaksi")}
            description={tr("Catat pengeluaran pertamamu lewat tombol + di bawah.")}
          />
        </Card>
      )}
    </section>
  );
}
