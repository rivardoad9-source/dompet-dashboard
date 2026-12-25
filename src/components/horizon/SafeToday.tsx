"use client";

import { CircleHelp } from "lucide-react";
import { useMemo, useState, type CSSProperties } from "react";
import { safeToSpend } from "@/lib/bills";
import { cn } from "@/lib/cn";
import { formatIDR, formatNumberInput, parseNumberInput, plain, todayISO } from "@/lib/format";
import { banknotes } from "@/lib/horizon";
import { tr } from "@/lib/i18n";
import { liquidBalance } from "@/lib/stats";
import { actions, useStore } from "@/lib/store";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { CashCount, NOTE_COLOR } from "./CashCount";

/** Jatah hari ini sebagai lembar uang. Ketuk satu lembar untuk mencatat nominal itu. */
export function SafeToday({ now }: { now: Date }) {
  const { state } = useStore();
  const { privacy, incomeGuess } = state.settings;
  const sheet = useTransactionSheet();
  const [explain, setExplain] = useState(false);
  const [counting, setCounting] = useState(false);
  const balance = liquidBalance(state);
  const s = useMemo(() => safeToSpend(state, balance, now, incomeGuess), [state, balance, now, incomeGuess]);
  const money = (n: number) => (privacy ? "Rp •••••" : formatIDR(Math.round(n)));

  if (!s) return <Setup empty={!state.transactions.length} />;

  const over = s.leftToday < 0;
  const days = s.limitedBy === "cash" ? s.cashDays : s.incomeDays;
  // Jatah besok kalau sisa bulan ini dibagi ulang tanpa hari ini.
  const tomorrow = Math.max(0, Math.floor((s.perDay * days - s.spentToday) / Math.max(1, days - 1) / 1000) * 1000);

  return (
    <section className="hz-blk">
      <div className="hz-bh">
        <h2 className="flex items-center">
          {over ? tr("Lewat jatah hari ini") : tr("Aman dipakai hari ini")}
          <button type="button" className="hz-ib -my-3 text-ink-muted" aria-label={tr("Cara hitungnya")} onClick={() => setExplain(true)}>
            <CircleHelp aria-hidden className="size-[17px]" />
          </button>
        </h2>
      </div>
      <p className="hz-sf tabular-nums">
        {money(Math.abs(s.leftToday))}
        <small>{over ? tr("di atas {v0}", { v0: money(s.perDay) }) : tr("dari {v0}", { v0: money(s.perDay) })}</small>
      </p>
      {s.perDay < 1000 ? (
        // Jatahnya memang nol: sebutkan sebabnya, bukan "habis untuk hari ini".
        <p className="hz-say">
          {s.limitedBy === "income"
            ? tr("Belanja dan tagihan bulan ini sudah melewati pemasukan bulananmu, {v0}. Jatahnya mulai lagi bulan depan.", { v0: money(s.avgIncome) })
            : tr("Uang yang ada sudah disisihkan untuk tagihan yang akan datang.")}
        </p>
      ) : over ? (
        <p className="hz-say" data-bad>
          {tr("Tidak apa-apa kalau memang perlu. Mulai besok jatahnya sekitar {v0} sehari.", { v0: money(tomorrow) })}
        </p>
      ) : s.leftToday < 1000 ? (
        <p className="hz-say">{tr("Pas habis untuk hari ini.")}</p>
      ) : (
        <div className="hz-notes">
          {banknotes(s.leftToday).map((n, i) => (
            <button
              key={`${n.value}-${i}`}
              type="button"
              className="hz-note"
              style={{ "--c": NOTE_COLOR[n.value], zIndex: i } as CSSProperties}
              aria-label={tr("Catat {v0}", { v0: formatIDR(n.value) })}
              onClick={() => sheet.open(undefined, { preset: { amount: n.value } })}
            >
              <b>{privacy ? "•••" : plain(n.value)}</b>
              {n.count > 1 ? <em>× {n.count}</em> : null}
            </button>
          ))}
        </div>
      )}

      <Sheet open={explain} onClose={() => setExplain(false)} title={tr("Cara angka hari ini dihitung")}>
        <ul className="zw-math">
          <Line label={s.months.length ? tr("Rata-rata pemasukan, {v0} bulan", { v0: s.months.length }) : tr("Pemasukan sebulan, perkiraanmu")} value={money(s.avgIncome)} />
          <Line label={tr("Tagihan yang dilacak")} value={`− ${money(s.fixedBills)}`} />
          <Line label={tr("Belanja bulan ini sebelum hari ini")} value={`− ${money(s.spentBefore)}`} />
          {s.incomeNext > 0 ? <Line label={tr("Jatah {v0} hari awal bulan depan", { v0: s.incomeDays - s.daysLeft })} value={`+ ${money(s.incomeNext)}`} /> : null}
          <Line pick={s.limitedBy === "income"} label={tr("Per hari untuk {v0} hari", { v0: s.incomeDays })} value={money(s.perDayIncome)} />
        </ul>
        <ul className="zw-math mt-3">
          <Line label={tr("Cash pagi ini")} value={money(s.cashMorning)} />
          <Line label={tr("Tagihan yang belum dibayar")} value={`− ${money(s.unpaidBills)}`} />
          {s.cashNextBills > 0 ? <Line label={tr("Tagihan awal bulan depan")} value={`− ${money(s.cashNextBills)}`} /> : null}
          <Line pick={s.limitedBy === "cash"} label={tr("Per hari untuk {v0} hari", { v0: s.cashDays })} value={money(s.perDayCash)} />
        </ul>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">
          {s.limitedBy === "income"
            ? tr("Yang dipakai adalah angka yang lebih kecil. Saat ini batasnya dari rata-rata pemasukan, jadi uang masuk hari ini belum menambah jatah.")
            : tr("Yang dipakai adalah angka yang lebih kecil. Saat ini batasnya dari cash yang ada, jadi uang masuk langsung menambah jatah.")}
        </p>
        <button
          type="button"
          className="hz-bt my-4 w-full"
          onClick={() => {
            setExplain(false);
            window.setTimeout(() => setCounting(true), 360);
          }}
        >
          {tr("Hitung uangmu")}
        </button>
      </Sheet>
      <CashCount open={counting} onClose={() => setCounting(false)} />
    </section>
  );
}

function Line({ label, value, pick }: { label: string; value: string; pick?: boolean }) {
  return (
    <li className={cn(pick && "zw-pick")}>
      <span>{label}</span>
      <span>{value}</span>
    </li>
  );
}

/** Pengguna baru: dua angka cukup untuk langsung dapat jatah harian. */
function Setup({ empty }: { empty: boolean }) {
  const toast = useToast();
  const [cash, setCash] = useState("");
  const [income, setIncome] = useState("");
  const [error, setError] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = parseNumberInput(cash);
    const i = parseNumberInput(income);
    if (empty && !c) return setError(tr("Isi uang yang kamu punya sekarang."));
    if (!i) return setError(tr("Isi perkiraan pemasukan sebulan, kira-kira saja."));
    if (c) {
      actions.addTransaction({ type: "in", amount: c, categoryId: "lain-masuk", note: tr("Uang awal"), date: todayISO(), opening: true });
      actions.setSettings({ incomeGuess: i, cashCheckedAt: todayISO() });
    } else actions.setSettings({ incomeGuess: i });
    toast.success(tr("Siap. Catat belanja pertamamu lewat tombol +"));
  }

  return (
    <form className="hz-blk" onSubmit={submit}>
      <h2 className="text-[17px] font-semibold text-ink">{tr("Berapa yang aman dipakai sehari?")}</h2>
      {/* Berdampingan, supaya tombolnya terlihat tanpa menggulir di ponsel pendek. */}
      <div className={cn("mt-3 grid items-end gap-2.5", empty && "grid-cols-2")}>
        {empty ? (
          <label className="block text-[13px] font-semibold text-ink">
            {tr("Uang yang kamu punya sekarang")}
            <input className="hz-in mt-1.5 font-medium" inputMode="numeric" value={cash} onChange={(e) => setCash(formatNumberInput(e.target.value))} placeholder="Rp 0" />
          </label>
        ) : null}
        <label className="block text-[13px] font-semibold text-ink">
          {tr("Pemasukan di bulan biasa")}
          <input className="hz-in mt-1.5 font-medium" inputMode="numeric" value={income} onChange={(e) => setIncome(formatNumberInput(e.target.value))} placeholder={tr("Kira-kira saja")} />
        </label>
      </div>
      {error ? (
        <p role="alert" className="mt-2.5 text-[13px] font-semibold text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" className="hz-bt mt-3.5 w-full" data-pri>
        {tr("Hitungkan")}
      </button>
    </form>
  );
}
