"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { billSuggestions, trackedBills, type BillStatus } from "@/lib/bills";
import { cn } from "@/lib/cn";
import { formatIDR, monthShort, parseNumberInput, formatNumberInput } from "@/lib/format";
import { actions, useStore } from "@/lib/store";
import { billDueText, CategoryDot, toneClass } from "@/components/home/ZCards";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { Skeleton } from "@/components/ui/Feedback";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { dateLocale, getLang, tr } from "@/lib/i18n";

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
  const privacy = state.settings.privacy;
  const money = (n: number) => (privacy ? "Rp ••••" : formatIDR(Math.round(n)));

  const now = useMemo(() => new Date(), []);
  const bills = useMemo(() => trackedBills(state, now), [state, now]);
  const suggestions = useMemo(() => billSuggestions(state), [state]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-[560px] space-y-3">
        <Skeleton className="h-44 rounded-card" />
        <Skeleton className="h-64 rounded-card" />
      </div>
    );
  }

  const total = bills.reduce((s, b) => s + b.amount, 0);
  const left = bills.filter((b) => !b.paid).reduce((s, b) => s + b.amount, 0);
  const y = now.getFullYear();
  const m = now.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const prevKey = `${new Date(y, m - 1, 1).getFullYear()}-${String(new Date(y, m - 1, 1).getMonth() + 1).padStart(2, "0")}`;
  const lastIncome = state.transactions
    .filter((t) => t.type === "in" && t.date.startsWith(prevKey))
    .reduce((s, t) => s + t.amount, 0);

  const dueDays = new Map<number, boolean>();
  for (const b of bills) {
    const d = Math.min(b.day, dim);
    dueDays.set(d, (dueDays.get(d) ?? true) && b.paid);
  }
  const mShort = monthShort(m);
  const open = bills.find((b) => b.key === openKey) ?? null;

  function track(key: string) {
    const before = state.bills;
    actions.trackBill(key);
    toast.show(tr("Tagihan dilacak"), { tone: "success", action: { label: tr("Urungkan"), onClick: () => actions.restoreBills(before) } });
  }
  function dismiss(key: string) {
    const before = state.bills;
    actions.dismissBill(key);
    toast.show(tr("Oke, bukan tagihan"), { tone: "success", action: { label: tr("Urungkan"), onClick: () => actions.restoreBills(before) } });
  }

  return (
    <div className="mx-auto max-w-[560px]">
      <section className="zw-glass dp-rise p-[18px] px-5">
        <p className="text-[13px] font-medium text-ink-muted">{tr("Tagihan tetap tiap bulan")}</p>
        <p className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
          <span className="text-xl font-semibold text-ink-muted">Rp</span>
          <span className="text-[32px] font-bold leading-tight tracking-tight text-ink">
            {privacy ? "••••" : Math.round(total).toLocaleString("id-ID")}
          </span>
        </p>
        <p className="mt-1 text-[13px] text-ink-muted">
          {lastIncome && total ? tr("{v0}% dari pemasukan bulan lalu.", { v0: Math.round((total / lastIncome) * 100) }) + " " : ""}
          {bills.length ? tr("{v0} masih harus dibayar bulan ini.", { v0: money(left) }) : tr("Belum ada yang dilacak.")}
        </p>
        <div className="zw-strip" style={{ ["--n" as string]: dim }} aria-hidden>
          {Array.from({ length: dim }, (_, i) => {
            const d = i + 1;
            return (
              <i
                key={d}
                className={cn(
                  d < now.getDate() && "zw-past",
                  d === now.getDate() && "zw-today",
                  dueDays.has(d) && "zw-due",
                  dueDays.get(d) && "zw-paid",
                )}
              />
            );
          })}
        </div>
        <div className="mt-1.5 flex justify-between gap-2 text-xs text-ink-muted">
          <span>1 {mShort}</span>
          <span className="flex gap-2.5">
            <span>
              <i className="zw-dot" />
              {tr("jatuh tempo")}
            </span>
            <span>
              <i className="zw-dot zw-dot-f" />
              {tr("dibayar")}
            </span>
          </span>
          <span>
            {dim} {mShort}
          </span>
        </div>
      </section>

      {bills.length ? (
        <>
          <div className="mx-1 mb-1 mt-6 flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold text-ink">{tr("Bulan ini")}</h2>
            <span className="text-[13px] text-ink-muted">
              {tr("{v0} dari {v1} dibayar", { v0: bills.filter((b) => b.paid).length, v1: bills.length })}
            </span>
          </div>
          <ul>
            {bills.map((b) => {
              const due = billDueText(b);
              return (
                <li key={b.key}>
                  <button
                    type="button"
                    onClick={() => setOpenKey(b.key)}
                    className="grid w-full grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-1.5 py-2.5 text-left transition-colors active:bg-brand-soft"
                  >
                    <CategoryDot categoryId={b.categoryId} />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-medium text-ink">{b.name}</span>
                      <span className={cn("block text-[13px]", toneClass(due.tone))}>
                        {b.paid ? <span className="zw-paidck" aria-hidden>✓</span> : null}
                        {due.text}
                      </span>
                    </span>
                    <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-ink">{money(b.amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <div className="px-3 py-8 text-center text-[15px] text-ink-muted">
          <b className="mb-1 block text-[17px] text-ink">{tr("Belum ada tagihan yang dilacak")}</b>
          {tr("Tagihan muncul di sini begitu ada pengeluaran yang berulang tiap bulan, atau tambahkan sendiri.")}
        </div>
      )}

      {suggestions.length ? (
        <>
          <h2 className="mx-1 mb-1 mt-6 text-[17px] font-semibold text-ink">{tr("Sepertinya tagihan")}</h2>
          {suggestions.map((b) => (
            <div key={b.key} className="zw-sug mt-2.5">
              <div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3">
                <CategoryDot categoryId={b.categoryId} />
                <span className="min-w-0">
                  <b className="block truncate text-[15px] font-semibold text-ink">{b.name}</b>
                  <span className="text-[13px] text-ink-muted">
                    {tr("Dibayar {v0}, sekitar tanggal {v1}", {
                      v0: b.months.map((k) => monthShort(Number(k.slice(5, 7)) - 1)).join(", "),
                      v1: ord(b.day),
                    })}
                  </span>
                </span>
                <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-ink">{money(b.amount)}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button type="button" className="zw-btn h-[42px] text-[13px]" onClick={() => dismiss(b.key)}>
                  {tr("Bukan tagihan")}
                </button>
                <button type="button" className="zw-btn zw-btn-pri h-[42px] text-[13px]" onClick={() => track(b.key)}>
                  {tr("Lacak")}
                </button>
              </div>
            </div>
          ))}
        </>
      ) : null}

      <button type="button" onClick={() => setAdding(true)} className="zw-addb mt-5">
        <Plus className="size-[18px]" strokeWidth={2.2} />
        {tr("Tambah tagihan sendiri")}
      </button>

      <BillSheet
        bill={open}
        privacy={privacy}
        onClose={() => setOpenKey(null)}
        onPay={(b) => {
          setOpenKey(null);
          window.setTimeout(
            () => sheet.open(undefined, { preset: { type: "out", amount: b.amount, categoryId: b.categoryId, note: b.name } }),
            320,
          );
        }}
        onStop={(b) => {
          const before = state.bills;
          setOpenKey(null);
          if (b.manual) actions.removeManualBill(b.key);
          else actions.dismissBill(b.key);
          toast.show(tr("Berhenti dilacak"), { tone: "success", action: { label: tr("Urungkan"), onClick: () => actions.restoreBills(before) } });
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
  const due = billDueText(b);
  return (
    <Sheet open={Boolean(bill)} onClose={onClose} title={b.name} description={tr("Setiap bulan sekitar tanggal {v0}", { v0: ord(b.day) })}>
      <div className="flex items-center gap-3">
        <CategoryDot categoryId={b.categoryId} size={48} />
        <span>
          <span className="block text-[32px] font-bold tabular-nums tracking-tight text-ink">
            {privacy ? "Rp ••••" : formatIDR(b.amount)}
          </span>
          <span className={cn("block text-[13px]", toneClass(due.tone))}>{due.text}</span>
        </span>
      </div>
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
        <button type="button" className="zw-btn" onClick={() => onStop(b)}>
          {tr("Berhenti lacak")}
        </button>
        <button type="button" className="zw-btn zw-btn-pri" onClick={() => onPay(b)}>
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
    actions.addManualBill({ key: n.toLowerCase(), name: n, categoryId: "tagihan", amount: a, day: d });
    onAdded(n);
    setName("");
    setAmount("");
    setDay("");
    setError("");
    onClose();
  }

  const field =
    "mt-1 h-12 w-full rounded-[14px] border border-line bg-surface-2 px-3.5 text-base text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface focus:outline-none";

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
          <button type="button" className="zw-btn" onClick={onClose}>
            {tr("Batal")}
          </button>
          <button type="submit" className="zw-btn zw-btn-pri">
            {tr("Tambah")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
