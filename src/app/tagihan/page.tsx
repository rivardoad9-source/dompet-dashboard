"use client";

import { Check, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { billSuggestions, trackedBills, type BillStatus } from "@/lib/bills";
import { getCategory } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatIDR, formatNumberInput, parseNumberInput, plain, todayISO, toISO } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { dateLocale, getLang, tr } from "@/lib/i18n";
import { actions, useStore } from "@/lib/store";
import type { BillsState } from "@/lib/types";
import { BillLine, dayIn } from "@/components/horizon/BillLine";
import { billWhen } from "@/components/horizon/billText";
import { TopAction } from "@/components/shell/TopAction";
import { useRecorded } from "@/components/transaction/useRecorded";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { Skeleton } from "@/components/ui/Feedback";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";

const ord = (n: number) => {
  if (getLang() === "id") return `${n}`;
  const v = n % 100;
  return n + (v > 10 && v < 14 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th");
};

/**
 * Tagihan rutin. Tidak ada setelan di awal: pengeluaran yang berulang tiap
 * bulan muncul sebagai saran, dan pengguna cukup memilih "Lacak" atau "Bukan
 * tagihan". Tagihan yang belum pernah tercatat bisa ditambah sendiri.
 */
export default function TagihanPage() {
  const { state, hydrated } = useStore();
  const toast = useToast();
  const sheet = useTransactionSheet();
  const recorded = useRecorded();
  const privacy = state.settings.privacy;
  const money = (n: number) => (privacy ? "Rp ••••" : formatIDR(Math.round(n)));

  const now = useToday();
  const bills = useMemo(() => trackedBills(state, now), [state, now]);
  const suggestions = useMemo(() => billSuggestions(state), [state]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const byDay = useMemo(() => [...bills].sort((a, b) => a.day - b.day), [bills]);

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-[560px]">
        <div className="hz-sky" style={{ height: "calc(var(--bar-h) + 250px)" }} />
        <Skeleton className="mt-6 h-64 rounded-[18px]" />
      </div>
    );
  }

  const total = bills.reduce((s, b) => s + b.amount, 0);
  const unpaid = bills.filter((b) => !b.paid);
  const left = unpaid.reduce((s, b) => s + b.amount, 0);
  const open = bills.find((b) => b.key === openKey) ?? null;
  const ask = suggestions[0];

  const undoTo = (before: BillsState) => ({ label: tr("Urungkan"), onClick: () => actions.restoreBills(before) });
  function track(key: string) {
    const before = state.bills;
    actions.trackBill(key);
    toast.show(tr("Tagihan dilacak"), { action: undoTo(before) });
  }
  function dismiss(key: string) {
    const before = state.bills;
    actions.dismissBill(key);
    toast.show(tr("Oke, bukan tagihan"), { action: undoTo(before) });
  }
  /** Nominal tetap langsung dicatat. Yang berubah tiap bulan ditanyakan dulu. */
  function pay(b: BillStatus) {
    const varies = new Set(b.payments.slice(0, 6).map((t) => t.amount)).size > 1;
    const base = { type: "out" as const, categoryId: b.categoryId, note: b.name };
    if (varies) sheet.open(undefined, { preset: { ...base, lastAmount: b.amount } });
    else recorded({ ...base, amount: b.amount, date: todayISO() });
  }

  return (
    <div className="mx-auto max-w-[560px]">
      <TopAction label={tr("Tambah tagihan")} onClick={() => setAdding(true)}>
        <Plus aria-hidden className="size-[22px]" />
      </TopAction>
      <section className="hz-sky pb-[18px]">
        <div className="hz-lab">{unpaid.length ? tr("Belum dibayar bulan ini") : bills.some((b) => b.paidOn) ? tr("Lunas semua bulan ini") : tr("Tagihan bulan ini")}</div>
        <p className="hz-big tabular-nums">
          <i>Rp</i>
          {plain(unpaid.length ? left : total, privacy)}
        </p>
        <p className="hz-cmp">
          {bills.length
            ? tr("{v0} dari {v1} dibayar, {v2} setiap bulan", { v0: bills.filter((b) => b.paidOn).length, v1: bills.length, v2: money(total) })
            : tr("Belum ada yang dilacak.")}
        </p>
        {bills.length ? <BillLine bills={byDay} now={now} onOpen={setOpenKey} /> : null}
      </section>

      {bills.length ? (
        <div className="mt-2">
          {byDay.map((b) => {
            const cat = getCategory(b.categoryId);
            const Icon = cat.icon;
            const due = new Date(now.getFullYear(), now.getMonth(), dayIn(b.day, now));
            return (
              <section key={b.key} className="hz-day">
                <div className="hz-rail" data-now={due.getDate() === now.getDate() || undefined}>
                  <b>{due.getDate()}</b>
                  <span>{due.toLocaleDateString(dateLocale(), { weekday: "short" })}</span>
                </div>
                <div className="hz-rows flex items-center">
                  <button type="button" className="hz-row min-w-0 flex-1" onClick={() => setOpenKey(b.key)}>
                    <Icon aria-hidden className="size-5" style={{ color: `var(${cat.colorVar})` }} />
                    <span className={cn("n", b.paidOn && "text-ink-muted")}>{b.name}</span>
                    <span className="a">{plain(b.amount, privacy)}</span>
                  </button>
                  {b.paidOn ? (
                    <span className="hz-tick" role="img" aria-label={tr("Lunas")}>
                      <Check aria-hidden className="size-[13px]" strokeWidth={3.2} />
                    </span>
                  ) : b.paid ? (
                    <span className="ml-2 whitespace-nowrap text-[13px] text-ink-muted">{tr("mulai {v0}", { v0: b.due.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" }) })}</span>
                  ) : (
                    <button type="button" className="hz-pay ml-2" aria-label={tr("Bayar {v0}", { v0: b.name })} onClick={() => pay(b)}>
                      {tr("Bayar")}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="hz-empty">
          <b>{tr("Belum ada tagihan yang dilacak")}</b>
          {tr("Tagihan muncul di sini begitu ada pengeluaran yang berulang tiap bulan, atau tambahkan sendiri.")}
          <button type="button" className="hz-bt mx-auto mt-4" onClick={() => setAdding(true)}>
            {tr("Tambah tagihan")}
          </button>
        </div>
      )}

      {ask ? (
        <section key={ask.key} className="hz-ask hz-ask-in">
          <p>
            <b className="font-semibold">{tr("Apakah {v0} tagihan bulanan?", { v0: ask.name })}</b>
            <span>{tr("{v0} sekitar tanggal {v1}, {v2} bulan berturut-turut", { v0: money(ask.amount), v1: ord(ask.day), v2: ask.months.length })}</span>
          </p>
          <div className="hz-duo">
            <button type="button" className="hz-bt" onClick={() => dismiss(ask.key)}>
              {tr("Bukan")}
            </button>
            <button type="button" className="hz-bt" data-pri onClick={() => track(ask.key)}>
              {tr("Ya, lacak")}
            </button>
          </div>
        </section>
      ) : null}

      <BillSheet
        bill={open}
        privacy={privacy}
        onClose={() => setOpenKey(null)}
        onPay={(b) => {
          setOpenKey(null);
          window.setTimeout(() => pay(b), 360);
        }}
        onStop={(b) => {
          const before = state.bills;
          setOpenKey(null);
          if (b.manual) actions.removeManualBill(b.key);
          else actions.dismissBill(b.key);
          toast.show(tr("Berhenti dilacak"), { action: undoTo(before) });
        }}
      />
      <AddBillSheet open={adding} onClose={() => setAdding(false)} onAdded={(name) => toast.success(tr("{v0} ditambahkan", { v0: name }))} />
    </div>
  );
}

function BillSheet({
  bill,
  privacy,
  onClose,
  onPay,
  onStop,
}: {
  bill: BillStatus | null;
  privacy: boolean;
  onClose: () => void;
  onPay: (b: BillStatus) => void;
  onStop: (b: BillStatus) => void;
}) {
  // Simpan isi terakhir supaya animasi keluar tidak menampilkan sheet kosong.
  const [shown, setShown] = useState<BillStatus | null>(bill);
  if (bill && bill !== shown) setShown(bill);
  const b = bill ?? shown;
  if (!b) return null;
  return (
    <Sheet open={Boolean(bill)} onClose={onClose} title={b.name} description={tr("Setiap bulan sekitar tanggal {v0}", { v0: ord(b.day) })}>
      <p className="hz-big tabular-nums">
        <i>Rp</i>
        {plain(b.amount, privacy)}
      </p>
      <p className={cn("text-[13px] first-letter:uppercase", !b.paid && b.daysUntil < 0 ? "font-semibold text-danger" : "text-ink-muted")}>{billWhen(b)}</p>
      {b.payments.length ? (
        <ul className="zw-math mt-4">
          {b.payments.slice(0, 4).map((t) => (
            <li key={t.id}>
              <span>
                {new Date(`${t.date}T00:00:00`).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" })}
              </span>
              <span>{privacy ? "Rp ••••" : formatIDR(t.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[13px] text-ink-muted">{tr("Belum ada pembayaran tercatat.")}</p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2.5 pb-4">
        <button type="button" className="hz-bt" onClick={() => onStop(b)}>
          {tr("Berhenti lacak")}
        </button>
        <button type="button" className="hz-bt" data-pri onClick={() => onPay(b)}>
          {tr("Catat pembayaran")}
        </button>
      </div>
    </Sheet>
  );
}

function AddBillSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (name: string) => void }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState("");
  const [error, setError] = useState("");

  function submit() {
    const n = name.trim();
    // Tanggalnya sudah lewat: bulan ini dianggap beres, bukan langsung telat.
    const now = new Date();
    const a = parseNumberInput(amount);
    const d = Number(day);
    const err = !n
      ? tr("Beri nama tagihannya.")
      : a <= 0
        ? tr("Isi nominalnya.")
        : !(Number.isInteger(d) && d >= 1 && d <= 31)
          ? tr("Tanggal jatuh tempo harus 1 sampai 31.")
          : "";
    if (err) return setError(err);
    actions.addManualBill({ key: n.toLowerCase(), name: n, categoryId: "tagihan", amount: a, day: d, ...(d < now.getDate() && { from: toISO(new Date(now.getFullYear(), now.getMonth() + 1, 1)).slice(0, 7) }) });
    onAdded(n);
    setName("");
    setAmount("");
    setDay("");
    setError("");
    onClose();
  }

  const field = "hz-in mt-1.5";

  return (
    <Sheet open={open} onClose={onClose} title={tr("Tambah tagihan")} description={tr("Untuk tagihan yang belum pernah kamu catat.")}>
      <form
        className="space-y-3 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="block text-[13px] text-ink-muted">
          {tr("Nama")}
          <input data-autofocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={tr("Sewa kos")} className={field} />
        </label>
        <label className="block text-[13px] text-ink-muted">
          {tr("Nominal (Rp)")}
          <input inputMode="numeric" value={amount} onChange={(e) => setAmount(formatNumberInput(e.target.value))} placeholder="0" className={field} />
        </label>
        <label className="block text-[13px] text-ink-muted">
          {tr("Tanggal jatuh tempo tiap bulan")}
          <input
            inputMode="numeric"
            value={day}
            maxLength={2}
            onChange={(e) => setDay(e.target.value.replace(/\D/g, ""))}
            placeholder={tr("1 sampai 31")}
            className={field}
          />
        </label>
        {error ? (
          <p role="alert" className="px-1 text-[13px] font-medium text-danger">
            {error}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button type="button" className="hz-bt" onClick={onClose}>
            {tr("Batal")}
          </button>
          <button type="submit" className="hz-bt" data-pri>
            {tr("Tambah")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
