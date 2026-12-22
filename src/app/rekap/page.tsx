"use client";

import { useMemo, useSyncExternalStore, useState, type CSSProperties } from "react";
import { formatIDR, monthName } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { curve, mix, ridge, ridgeTone, spendPerDay, type Pt, type Rgb } from "@/lib/horizon";
import { tr } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { RecapStory } from "@/components/recap/RecapStory";

const WHITE: Rgb = [255, 255, 255];
const rgb = (c: Rgb) => `rgb(${c.join(" ")})`;
const MAX = 12;

function onResize(cb: () => void) {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
}

/**
 * Rekap: setiap bulan satu punggung bukit dari belanja hariannya, yang
 * terjauh paling pucat. Bulan berjalan paling depan. Ketuk untuk ceritanya.
 */
export default function RekapPage() {
  const { state, hydrated } = useStore();
  const { privacy } = state.settings;
  const now = useToday();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [story, setStory] = useState<{ key: string; from: HTMLElement } | null>(null);
  const vh = useSyncExternalStore(onResize, () => window.innerHeight, () => 800);

  const months = useMemo(() => {
    const keys = [...new Set(state.transactions.filter((t) => t.type === "out").map((t) => t.date.slice(0, 7)))].filter((k) => k <= current).sort().slice(-MAX);
    return keys.map((key) => {
      const days = spendPerDay(state.transactions, key);
      return { key, days, spent: days.reduce((a, b) => a + b, 0) };
    });
  }, [state.transactions, current]);

  const n = months.length;
  if (!hydrated) return <div className="hz-skybg hz-range" style={{ height: vh }} />;
  if (!n) {
    return (
      <div className="hz-skybg hz-range" style={{ height: vh }}>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          {[
            [56, 0, 0.35],
            [68, 2, 0.6],
            [80, 4, 1],
          ].map(([y, a, o]) => (
            <path key={y} fill="#fff" opacity={o} d={`${curve(Array.from({ length: 9 }, (_, i): Pt => [(i / 8) * 100, y - Math.abs(Math.sin(i * 1.7 + a)) * 9]))}V100H0Z`} />
          ))}
        </svg>
        <div className="absolute inset-x-0 top-[120px] mx-auto max-w-[300px] text-center text-[15px] text-[var(--sky-ink)]">
          <b className="mb-1 block text-[17px] text-ink">{tr("Bentang alammu mulai dari sini")}</b>
          {tr("Setiap bulan jadi satu bukit, dibentuk oleh hari-hari kamu belanja.")}
        </div>
      </div>
    );
  }

  const step = Math.max(86, Math.min(112, (vh - 290) / n));
  const amp = step - 40;
  const first = Math.max(112, vh - 138 - n * step);
  const total = Math.max(vh, first + n * step + 138);
  const thisYear = String(now.getFullYear());

  return (
    <>
      <div className="hz-skybg hz-range" style={{ height: total }}>
        <p className="absolute top-[calc(var(--bar-h)+4px)] left-[max(20px,calc(50%-280px))] text-[13px] font-medium text-[var(--sky-ink)] lg:top-6">{tr("Ketuk satu bulan untuk membuka ceritanya")}</p>
        {months.map(({ key, days, spent }, i) => {
          const tone = ridgeTone(n < 2 ? 1 : i / (n - 1));
          const front = i === n - 1;
          const top = first + i * step;
          const h = front ? total - top : step + amp + 30;
          const shape = ridge(days);
          const path = curve(shape.map((v, d): Pt => [(d / (shape.length - 1)) * 100, amp + 6 - v * (amp - 4)]));
          const id = `rg-${key}`;
          return (
            <button key={key} type="button" className="hz-ridge" style={{ top, height: h, "--i": i } as CSSProperties} onClick={(e) => setStory({ key, from: e.currentTarget })}>
              <svg aria-hidden viewBox={`0 0 100 ${h}`} preserveAspectRatio="none">
                <defs>
                  <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="35" y2={step + amp + 20}>
                    <stop stopColor={rgb(mix(tone.fill, WHITE, 0.12))} />
                    <stop offset=".45" stopColor={rgb(tone.fill)} />
                    <stop offset="1" stopColor={rgb(front ? tone.fill : mix(tone.fill, WHITE, 0.3))} />
                  </linearGradient>
                </defs>
                <path d={`${path}V${h}H0Z`} fill={`url(#${id})`} />
                <path d={path} fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
              </svg>
              <span style={{ top: amp + 9, color: tone.ink }}>
                {monthName(Number(key.slice(5)) - 1)}
                {key.startsWith(thisYear) ? "" : ` ${key.slice(0, 4)}`}
                {key === current ? ` ${tr("sejauh ini")}` : ""}
                <em className="tabular-nums">{privacy ? "Rp •••••" : formatIDR(spent)}</em>
              </span>
            </button>
          );
        })}
      </div>
      {story ? <RecapStory monthKey={story.key} from={story.from} onClose={() => setStory(null)} /> : null}
    </>
  );
}
