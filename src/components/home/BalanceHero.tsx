"use client";

import { ChevronDown, Eye, EyeOff, PiggyBank } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";
import { formatCompact, formatIDR } from "@/lib/format";
import { publishHero, resetHero } from "@/lib/hero-bus";
import { getHeroMetric, heroLabel, type HeroContext, type HeroStat } from "@/lib/hero-metrics";
import { useReducedMotion } from "@/lib/hooks";
import { TX_SAVED, type TxSavedDetail } from "@/lib/motion-events";
import type { BudgetSummary, MonthTotals } from "@/lib/stats";
import { actions } from "@/lib/store";
import type { HeroMetric } from "@/lib/types";
import { Odometer } from "@/components/ui/Odometer";
import { HeroMetricSheet } from "./HeroMetricSheet";
import { tr } from "@/lib/i18n";

/**
 * Kartu saldo — jangkar Beranda.
 *
 * Angka besarnya bisa diganti lewat label yang berfungsi sebagai tombol; dua
 * pendampingnya tampil sebagai kapsul ringkas di bawahnya. Tabel metriknya di
 * `lib/hero-metrics.ts`.
 *
 * Gerakan yang hidup di kartu ini:
 * - angka besar berguling (Odometer), termasuk dari nol saat pembukaan;
 * - di tema Langit kartu ini kaca: kilau menyapu sesekali, dan cahaya serta
 *   kemiringan kecil mengikuti kursor atau jari;
 * - saat transaksi baru tersimpan untuk pertama kali dalam sesi, nominalnya
 *   terbang dari tombol catat ke angka ini, lalu kartu memancarkan gelombang.
 *   Selama nominal itu masih terbang, angka lama ditahan supaya gulirannya
 *   terjadi tepat saat nominal mendarat.
 */
export function BalanceHero({
  balance,
  saved,
  totals,
  summary,
  metric,
  monthKey: key,
  privacy,
}: {
  balance: number;
  saved: number;
  totals: MonthTotals;
  summary: BudgetSummary;
  metric: HeroMetric;
  monthKey: string;
  privacy: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const reduced = useReducedMotion();

  const context: HeroContext = {
    balance,
    income: totals.income,
    expense: totals.expense,
    net: totals.net,
    budgetRemaining: summary.remaining,
    budgetLimit: summary.limit,
  };
  const active = getHeroMetric(metric);
  const value = active.value(context);
  const label = heroLabel(active, key);

  /* ---- Tahan angka selama nominal terbang ---- */
  const [held, setHeld] = useState<number | null>(null);
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const cardRef = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const deltaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onSaved(e: Event) {
      const d = (e as CustomEvent<TxSavedDetail>).detail;
      const amountEl = amountRef.current;
      const ring = ringRef.current;
      const delta = deltaRef.current;
      if (!amountEl || !ring || !delta) return;

      const pulse = () => {
        replay(ring, "dp-hero-ring-go");
        delta.textContent = `${d.type === "in" ? "+" : "−"} ${formatIDR(d.amount)}`;
        delta.dataset.type = d.type;
        replay(delta, "dp-hero-delta-go");
      };

      const target = amountEl.getBoundingClientRect();
      const onScreen = target.bottom > 0 && target.top < window.innerHeight;
      if (onScreen) d.handled = true;
      if (!d.full || reduced || !d.origin || !onScreen) {
        if (!reduced && onScreen) pulse();
        return;
      }

      setHeld(valueRef.current);
      window.setTimeout(() => {
        const from = d.origin!;
        const t2 = amountEl.getBoundingClientRect();
        const token = document.createElement("div");
        token.className = "dp-token";
        token.textContent = `${d.type === "in" ? "+" : "−"} ${formatIDR(d.amount)}`;
        document.body.appendChild(token);
        const tx = t2.left + Math.min(t2.width, 220) / 2;
        const ty = t2.top + t2.height / 2;
        const mx = (from.x + tx) / 2 - 60;
        const my = Math.min(from.y, ty) + (from.y - ty) * 0.3;
        const at = (x: number, y: number, s: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
        const anim = token.animate(
          [
            { transform: at(from.x, from.y, 0.5), opacity: 0 },
            { transform: at(mx, my, 1.05), opacity: 1, offset: 0.45 },
            { transform: at(tx, ty, 0.45), opacity: 0 },
          ],
          { duration: 760, easing: "cubic-bezier(.45,0,.2,1)" },
        );
        anim.onfinish = anim.oncancel = () => {
          token.remove();
          setHeld(null);
          pulse();
        };
      }, d.delay ?? 0);
    }
    window.addEventListener(TX_SAVED, onSaved);
    return () => window.removeEventListener(TX_SAVED, onSaved);
  }, [reduced]);

  /* ---- Ringkasan untuk topbar saat kartu tergulir keluar ---- */
  useEffect(() => {
    publishHero({ label, text: privacy ? "Rp ••••••" : formatIDR(value), mounted: true });
  }, [label, value, privacy]);
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => publishHero({ visible: entry.isIntersecting }), {
      rootMargin: "-64px 0px 0px 0px",
    });
    io.observe(el);
    return () => {
      io.disconnect();
      resetHero();
    };
  }, []);

  /* ---- Cahaya dan kemiringan yang mengikuti jari (hanya tema Langit) ---- */
  usePointerGlow(cardRef, reduced);

  /* Pembukaan: angka berguling dari nol, sekali per sesi. */
  const [openingFrom] = useState(() => {
    if (typeof document === "undefined") return undefined;
    return document.documentElement.classList.contains("dp-seen") ? undefined : 0;
  });

  return (
    <div className="relative">
      <div
        ref={cardRef}
        className="dp-hero dp-hero-card dp-rise relative -mx-4 -mt-4 overflow-hidden rounded-b-[28px] px-5 pb-4 pt-3.5 text-hero-ink sm:px-6 sm:pb-5 sm:pt-4 lg:mx-0 lg:mt-0 lg:rounded-card lg:shadow-float"
      >
        <span aria-hidden className="dp-hero-glow" />

        <div className="relative flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPicking(true)}
            aria-haspopup="dialog"
            aria-expanded={picking}
            className="-ml-1 flex min-h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-1 text-[13px] font-medium text-hero-ink-muted transition-colors duration-200 hover:text-hero-ink"
          >
            <span className="truncate">{label}</span>
            <ChevronDown aria-hidden className="size-4 shrink-0" strokeWidth={2.4} />
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <Link
              href="/tabungan"
              className="hidden items-center gap-2 rounded-xl bg-hero-ink/10 px-3 py-2 text-xs font-semibold transition-colors duration-200 hover:bg-hero-ink/15 sm:inline-flex"
            >
              <PiggyBank aria-hidden className="size-4" />
              {tr("{v0} tersimpan", { v0: privacy ? "••••" : formatCompact(saved) })}
            </Link>
            <button
              type="button"
              onClick={() => actions.setSettings({ privacy: !privacy })}
              aria-pressed={privacy}
              aria-label={privacy ? tr("Tampilkan nominal") : tr("Sembunyikan nominal")}
              className="relative -mr-1.5 grid size-9 cursor-pointer place-items-center rounded-full before:absolute before:-inset-1 before:content-[''] text-hero-ink-muted transition duration-150 ease-[var(--ease-out)] hover:bg-hero-ink/10 hover:text-hero-ink active:scale-90"
            >
              {privacy ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
            </button>
          </div>
        </div>

        <div ref={amountRef} className="relative mt-0.5 flex">
          <Odometer
            value={held ?? value}
            from={openingFrom}
            privacy={privacy}
            className="text-[32px] font-bold leading-none tracking-tight"
          />
        </div>

        <div className="relative mt-3 flex flex-wrap gap-2">
          {active.companions.map((stat) => (
            <Capsule key={stat.label} stat={stat} context={context} monthKey={key} privacy={privacy} />
          ))}
        </div>
      </div>
      <div ref={ringRef} aria-hidden className="dp-hero-ring pointer-events-none absolute inset-0" />
      <div ref={deltaRef} aria-hidden className="dp-hero-delta pointer-events-none absolute right-5 top-14" />

      <HeroMetricSheet
        open={picking}
        onClose={() => setPicking(false)}
        value={active.id}
        onChange={(heroMetric) => actions.setSettings({ heroMetric })}
        context={context}
        monthKey={key}
        privacy={privacy}
      />
    </div>
  );
}

function replay(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/**
 * Kapsul pendamping: ikon arah dan nominal. Labelnya tetap dibacakan pembaca
 * layar, tapi tidak ditulis — ikon panah masuk/keluar sudah cukup jelas dan
 * kapsul jadi muat berdua dalam satu baris.
 */
function Capsule({
  stat,
  context,
  monthKey: key,
  privacy,
}: {
  stat: HeroStat;
  context: HeroContext;
  monthKey: string;
  privacy: boolean;
}) {
  const Icon = stat.icon;
  const v = stat.value(context);
  const tone = stat.tone ?? "neutral";
  return (
    <span className="dp-capsule inline-flex min-w-0 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-3.5 text-[15px] font-semibold">
      <span aria-hidden className="dp-capsule-icon grid size-7 shrink-0 place-items-center rounded-full" data-tone={tone}>
        <Icon className="size-3.5" strokeWidth={2.4} />
      </span>
      <span className="sr-only">{heroLabel(stat, key)}: </span>
      <span className="truncate tabular-nums">
        {privacy ? "Rp ••••" : `${stat.signed && v > 0 ? "+" : ""}${formatIDR(v)}`}
      </span>
    </span>
  );
}

/**
 * Cahaya lembut dan kemiringan kecil yang mengikuti penunjuk di atas kartu.
 * Nilainya didekati per frame (bukan langsung disetel), jadi gerakannya
 * mengalir dan tidak pernah melompat. Hanya aktif di tema Langit; tema lain
 * tidak punya lapisan kilau, dan CSS-nya mengabaikan variabel ini.
 */
function usePointerGlow(ref: RefObject<HTMLDivElement | null>, reduced: boolean) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const P = { tx: 50, ty: 0, x: 50, y: 0, trx: 0, try_: 0, rx: 0, ry: 0, raf: 0, lt: 0 };
    const langit = () => document.documentElement.dataset.theme === "langit";

    const tick = (now: number) => {
      const dt = P.lt ? Math.min(64, now - P.lt) : 16.7;
      P.lt = now;
      const k = 1 - Math.pow(0.86, dt / 16.7);
      P.x += (P.tx - P.x) * k;
      P.y += (P.ty - P.y) * k;
      P.rx += (P.trx - P.rx) * k;
      P.ry += (P.try_ - P.ry) * k;
      el.style.setProperty("--px", `${P.x.toFixed(2)}%`);
      el.style.setProperty("--py", `${P.y.toFixed(2)}%`);
      el.style.setProperty("--rx", `${P.rx.toFixed(3)}deg`);
      el.style.setProperty("--ry", `${P.ry.toFixed(3)}deg`);
      const moving =
        Math.abs(P.tx - P.x) + Math.abs(P.ty - P.y) + Math.abs(P.trx - P.rx) + Math.abs(P.try_ - P.ry) > 0.02;
      if (moving) P.raf = requestAnimationFrame(tick);
      else {
        P.raf = 0;
        P.lt = 0;
      }
    };
    const kick = () => {
      if (!P.raf) P.raf = requestAnimationFrame(tick);
    };
    const aim = (e: PointerEvent) => {
      if (!langit()) return;
      const r = el.getBoundingClientRect();
      const u = (e.clientX - r.left) / r.width;
      const v = (e.clientY - r.top) / r.height;
      P.tx = u * 100;
      P.ty = v * 100;
      if (!reduced) {
        P.try_ = (u - 0.5) * 6;
        P.trx = -(v - 0.5) * 6;
      }
      kick();
    };
    const enter = (e: PointerEvent) => {
      if (!langit()) return;
      const r = el.getBoundingClientRect();
      P.x = P.tx = ((e.clientX - r.left) / r.width) * 100;
      P.y = P.ty = ((e.clientY - r.top) / r.height) * 100;
      el.classList.add("dp-hov");
      aim(e);
    };
    const leave = () => {
      el.classList.remove("dp-hov");
      P.trx = 0;
      P.try_ = 0;
      kick();
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointermove", aim);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointercancel", leave);
    return () => {
      cancelAnimationFrame(P.raf);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointermove", aim);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointercancel", leave);
    };
  }, [ref, reduced]);
}
