"use client";

import { useState, type CSSProperties } from "react";
import { formatIDR, plain, shiftDay, todayISO } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { liquidBalance } from "@/lib/stats";
import { actions, useStore } from "@/lib/store";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";

/** Warna lembar rupiah, disederhanakan supaya angka putih di atasnya terbaca. */
const NOTE_COLOR: Record<number, string> = {
  100_000: "#b83a53",
  50_000: "#3568a8",
  20_000: "#2f7d55",
  10_000: "#7252a6",
  5_000: "#945d22",
  2_000: "#5f6b79",
  1_000: "#6b7327",
};
const VALUES = [100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000];

/**
 * Mencocokkan uang di dompet dengan saldo. Selisihnya dicatat apa adanya
 * sebagai satu transaksi, jadi saldo kembali benar tanpa menebak ke mana
 * uangnya pergi. Selisih di bawah Rp1.000 dianggap cocok: koin tidak dihitung.
 */
export function CashCount({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={tr("Hitung uangmu")}>
      <CountBody key={String(open)} onDone={onClose} />
    </Sheet>
  );
}

function CountBody({ onDone }: { onDone: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const [counts, setCounts] = useState<Record<number, number>>({});
  const balance = liquidBalance(state);
  const total = VALUES.reduce((s, v) => s + v * (counts[v] ?? 0), 0);
  const diff = total - balance;
  const match = Math.abs(diff) < 1000;
  const set = (v: number, n: number) => setCounts((c) => ({ ...c, [v]: Math.max(0, Math.min(999, n)) }));

  function done() {
    const today = todayISO();
    const first = !state.transactions.length;
    const checkedBefore = state.settings.cashCheckedAt;
    actions.setSettings({ cashCheckedAt: today });
    onDone();
    if (match) return toast.success(tr("Cocok. Cek berikutnya seminggu lagi."));
    const tx = actions.addTransaction({
      type: diff < 0 ? "out" : "in",
      amount: Math.abs(diff),
      categoryId: diff < 0 ? "lainnya" : "lain-masuk",
      note: diff < 0 ? tr("Belanja tak tercatat") : first ? tr("Uang awal") : tr("Uang lebih"),
      // Selisihnya terjadi sebelum dihitung, jadi tidak menambah angka hari ini.
      date: today.endsWith("-01") ? today : shiftDay(today, -1),
      // Hitungan pertama adalah uang awal, bukan pemasukan.
      ...(first ? { opening: true } : { adjust: true }),
    });
    toast.show(tr("Dompet dan ZWallet cocok lagi"), {
      action: {
        label: tr("Urungkan"),
        onClick: () => {
          actions.deleteTransaction(tx.id);
          actions.setSettings({ cashCheckedAt: checkedBefore });
        },
      },
    });
  }

  return (
    <>
      <div className="hz-amt hz-drag" style={{ height: 52 }}>
        <i>Rp</i>
        <b data-zero={!total || undefined}>{plain(total)}</b>
      </div>
      <p className="hz-pv" role="status" style={{ marginTop: 0 }}>
        {!total
          ? tr("Menurut ZWallet {v0}", { v0: formatIDR(balance) })
          : match
            ? tr("Cocok dengan ZWallet")
            : diff < 0
              ? tr("{v0} kurang dari catatan ZWallet", { v0: formatIDR(-diff) })
              : tr("{v0} lebih dari catatan ZWallet", { v0: formatIDR(diff) })}
      </p>
      {VALUES.map((v) => {
        const n = counts[v] ?? 0;
        return (
          <div key={v} className="hz-count">
            <button type="button" className="hz-note" style={{ "--c": NOTE_COLOR[v] } as CSSProperties} aria-label={tr("Tambah satu lembar {v0}", { v0: plain(v) })} onClick={() => set(v, n + 1)}>
              <b>{plain(v)}</b>
            </button>
            <span>{n ? plain(n * v) : ""}</span>
            <button type="button" className="hz-ib text-[22px]" aria-label={tr("Kurangi satu lembar {v0}", { v0: plain(v) })} onClick={() => set(v, n - 1)}>
              −
            </button>
            <input
              inputMode="numeric"
              maxLength={3}
              value={n}
              aria-label={tr("Jumlah lembar {v0}", { v0: plain(v) })}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => set(v, Number(e.target.value.replace(/\D/g, "")))}
            />
            <button type="button" className="hz-ib text-[22px]" aria-label={tr("Tambah satu lembar {v0}", { v0: plain(v) })} onClick={() => set(v, n + 1)}>
              +
            </button>
          </div>
        );
      })}
      <button type="button" className="hz-bt mt-2.5 w-full" data-pri={total ? true : undefined} disabled={!total} onClick={done}>
        {!total || match ? tr("Cocok") : diff < 0 ? tr("Catat {v0} yang kurang", { v0: formatIDR(-diff) }) : tr("Catat {v0} yang lebih", { v0: formatIDR(diff) })}
      </button>
    </>
  );
}
