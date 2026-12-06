"use client";

import { useMemo, useState } from "react";
import { monthRecap, pastMonths } from "@/lib/bills";
import { getCategory } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatIDR, monthKey, monthName } from "@/lib/format";
import { useStore } from "@/lib/store";
import { RecapStory } from "@/components/recap/RecapStory";
import { Skeleton } from "@/components/ui/Feedback";
import { tr } from "@/lib/i18n";

/**
 * Rekap per bulan. Bulan berjalan tampil sebagai pratinjau dengan progres
 * hari; bulan yang sudah selesai menjadi kartu yang membuka cerita enam kartu.
 */
export default function RekapPage() {
  const { state, hydrated } = useStore();
  const privacy = state.settings.privacy;
  const money = (n: number) => (privacy ? "Rp ••••" : formatIDR(Math.round(n)));
  const now = useMemo(() => new Date(), []);
  const current = monthKey(now);
  const months = useMemo(() => pastMonths(state.transactions, now), [state.transactions, now]);
  const cur = useMemo(() => monthRecap(state, current, now), [state, current, now]);
  const [story, setStory] = useState<{ key: string; from: HTMLElement } | null>(null);

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-[560px] space-y-3">
        <Skeleton className="h-48 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );
  }

  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const name = (k: string) => monthName(Number(k.slice(5, 7)) - 1);

  return (
    <div className="mx-auto max-w-[560px]">
      <section className="zw-glass dp-rise p-[18px] px-5">
        <p className="text-[13px] font-medium text-ink-muted">{tr("{v0} sejauh ini", { v0: name(current) })}</p>
        <p className="mt-0.5 flex items-baseline gap-1.5 whitespace-nowrap tabular-nums">
          <span className="text-xl font-semibold text-ink-muted">Rp</span>
          <span className="text-[32px] font-bold leading-tight tracking-tight text-ink">
            {privacy ? "••••" : Math.round(cur.spent).toLocaleString("id-ID")}
          </span>
          <span className="text-[15px] font-medium text-ink-muted">{tr("terpakai")}</span>
        </p>
        <p className="mt-1 text-[13px] text-ink-muted">
          {tr("Hari ke-{v0} dari {v1}. Rekap lengkap terbuka {v2}.", {
            v0: cur.daysCounted,
            v1: cur.byDay.length,
            v2: `1 ${monthName(next.getMonth())}`,
          })}
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded bg-ink/10" aria-hidden>
          <i className="block h-full rounded bg-brand" style={{ width: `${(cur.daysCounted / cur.byDay.length) * 100}%` }} />
        </div>
        <button
          type="button"
          className="zw-btn mt-3.5 w-full"
          onClick={(e) => setStory({ key: current, from: e.currentTarget })}
          disabled={!cur.count}
        >
          {tr("Lihat sejauh ini")}
        </button>
      </section>

      {months.length ? (
        <>
          <h2 className="mx-1 mb-1 mt-6 text-[17px] font-semibold text-ink">{tr("Bulan-bulan lalu")}</h2>
          {months.map((k, i) => {
            const r = monthRecap(state, k, now);
            const top = r.categories[0] ? getCategory(r.categories[0].categoryId).label : tr("Tidak ada");
            const max = Math.max(1, ...r.byDay);
            return (
              <button
                key={k}
                type="button"
                onClick={(e) => setStory({ key: k, from: e.currentTarget })}
                className={cn("zw-mcard dp-rise mt-3", i === 0 && "zw-mcard-dark")}
                style={{ ["--i" as string]: Math.min(i + 1, 6) }}
              >
                <span className="zw-mbars" aria-hidden>
                  {r.byDay.map((v, d) => (
                    <i key={d} style={{ height: `${Math.max(3, Math.sqrt(v / max) * 100)}%` }} />
                  ))}
                </span>
                <span className="block text-[32px] font-bold leading-tight tracking-tight">{name(k)}</span>
                <span className="zw-mcard-sub block text-[13px]">
                  {tr("{v0}, {v1} transaksi", { v0: k.slice(0, 4), v1: r.count })}
                </span>
                <span className="zw-mcard-sub mt-5 flex gap-6 text-[13px]">
                  <span>
                    {tr("Total belanja")}
                    <b className="zw-mcard-val block whitespace-nowrap text-[17px]">{money(r.spent)}</b>
                  </span>
                  <span className="min-w-0">
                    {tr("Teratas di luar tagihan")}
                    <b className="zw-mcard-val block truncate text-[17px]">{top}</b>
                  </span>
                </span>
              </button>
            );
          })}
        </>
      ) : (
        <div className="px-3 py-8 text-center text-[15px] text-ink-muted">
          <b className="mb-1 block text-[17px] text-ink">{tr("Belum ada bulan sebelumnya")}</b>
          {tr("Rekap pertamamu muncul begitu bulan ini selesai.")}
        </div>
      )}

      {story ? <RecapStory monthKey={story.key} from={story.from} onClose={() => setStory(null)} /> : null}
    </div>
  );
}
