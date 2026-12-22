"use client";

import { getCategory } from "@/lib/categories";
import { dateInline, todayISO } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { actions } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { useTransactionSheet } from "./TransactionSheetProvider";

/**
 * Mencatat transaksi baru dengan satu penutup yang sama di mana pun:
 * pemberitahuan dengan Urungkan, dan "Lagi" yang membuka lembar kosong di
 * tanggal yang sama untuk mengejar beberapa catatan sekaligus.
 */
export function useRecorded() {
  const toast = useToast();
  const sheet = useTransactionSheet();
  return (input: Omit<Transaction, "id" | "createdAt">) => {
    const tx = actions.addTransaction(input);
    const name = tx.note || getCategory(tx.categoryId).label;
    toast.show(tx.date === todayISO() ? tr("{v0} dicatat", { v0: name }) : tr("{v0} dicatat, {v1}", { v0: name, v1: dateInline(tx.date) }), {
      action: { label: tr("Urungkan"), onClick: () => actions.deleteTransaction(tx.id) },
      extra: { label: tr("Lagi"), onClick: () => sheet.open(undefined, { preset: { date: tx.date } }) },
    });
    return tx;
  };
}
