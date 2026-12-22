"use client";

import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { dateInline, formatIDR, todayISO } from "@/lib/format";
import { cashCheckDue, missedDay, usualNow } from "@/lib/guess";
import { tr } from "@/lib/i18n";
import { liquidBalance } from "@/lib/stats";
import { actions, useStore } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { useRecorded } from "@/components/transaction/useRecorded";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { useToast } from "@/components/ui/Toast";
import { CashCount } from "./CashCount";

type Kind = "missed" | "usual" | "cash";

/** Yang ditutup pengguna tidak kembali sampai aplikasi dibuka lagi. */
const dismissed = new Set<Kind>();

/**
 * Satu pertanyaan di Beranda, paling banyak satu dalam satu waktu: hari yang
 * lupa dicatat, belanja yang biasa di jam ini, atau cocokkan uang fisik.
 */
export function Question({ now }: { now: Date }) {
  const { state } = useStore();
  const { privacy, noSpendDays, cashCheckedAt } = state.settings;
  const toast = useToast();
  const sheet = useTransactionSheet();
  const recorded = useRecorded();
  const [, refresh] = useState(0);
  const [counting, setCounting] = useState(false);

  const missed = useMemo(() => missedDay(state.transactions, noSpendDays, now), [state.transactions, noSpendDays, now]);
  const usual = useMemo(() => usualNow(state.transactions), [state.transactions]);
  const balance = liquidBalance(state);

  const kind: Kind | null = !state.transactions.length
    ? null
    : missed && !dismissed.has("missed")
      ? "missed"
      : usual && !dismissed.has("usual")
        ? "usual"
        : balance > 0 && cashCheckDue(cashCheckedAt, now) && !dismissed.has("cash")
          ? "cash"
          : null;

  const money = (n: number) => (privacy ? "Rp •••••" : formatIDR(n));
  const hide = (k: Kind) => {
    dismissed.add(k);
    refresh((n) => n + 1);
  };

  const view = {
    missed: missed && {
      title: tr("Belum ada catatan {v0}", { v0: dateInline(missed) }),
      hint: tr("Ada yang kamu belanjakan?"),
      no: tr("Tidak belanja"),
      yes: tr("Tambahkan"),
      onNo: () => {
        actions.setNoSpend(missed, true);
        toast.show(tr("Dicatat sebagai hari tanpa belanja"), { action: { label: tr("Urungkan"), onClick: () => actions.setNoSpend(missed, false) } });
      },
      onYes: () => sheet.open(undefined, { preset: { date: missed } }),
    },
    usual: usual && {
      title: tr("{v0} lagi?", { v0: usual.note }),
      hint: tr("{v0}, sama seperti terakhir", { v0: money(usual.amount) }),
      no: tr("Nominal lain"),
      yes: tr("Catat"),
      onNo: () => {
        hide("usual");
        sheet.open(undefined, { preset: pickUp(usual) });
      },
      onYes: () => {
        hide("usual");
        recorded({ ...pickUp(usual), amount: usual.amount, date: todayISO() });
      },
    },
    cash: {
      title: tr("Ada {v0} di dompetmu?", { v0: money(balance) }),
      hint: tr("Cek singkat supaya angka hari ini tetap benar."),
      no: tr("Hitung dulu"),
      yes: tr("Ya, cocok"),
      onNo: () => setCounting(true),
      onYes: () => {
        actions.setSettings({ cashCheckedAt: todayISO() });
        toast.success(tr("Cocok. Cek berikutnya seminggu lagi."));
      },
    },
  };
  const q = kind && view[kind];

  return (
    <>
      {q ? (
        <section key={kind} className="hz-ask hz-ask-in">
          <button type="button" className="hz-ib" aria-label={tr("Nanti saja")} onClick={() => hide(kind)}>
            <X aria-hidden className="size-[17px]" />
          </button>
          <p>
            <b className="font-semibold">{q.title}</b>
            <span>{q.hint}</span>
          </p>
          <div className="hz-duo">
            <button type="button" className="hz-bt" onClick={q.onNo}>
              {q.no}
            </button>
            <button type="button" className="hz-bt" data-pri onClick={q.onYes}>
              {q.yes}
            </button>
          </div>
        </section>
      ) : null}
      <CashCount open={counting} onClose={() => setCounting(false)} />
    </>
  );
}

const pickUp = (t: Transaction) => ({ type: t.type, categoryId: t.categoryId, note: t.note });
