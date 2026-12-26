"use client";

import { Eye, EyeOff } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatIDR, monthName, plain } from "@/lib/format";
import { publishHero, resetHero } from "@/lib/hero-bus";
import { heroLabel, getHeroMetric } from "@/lib/hero-metrics";
import { curve, horizonData, onCurve, type HorizonData, type Pt } from "@/lib/horizon";
import { useReducedMotion } from "@/lib/hooks";
import { tr } from "@/lib/i18n";
import { TX_SAVED, type TxSavedDetail } from "@/lib/motion-events";
import { liquidBalance, monthTotals, totalSaved } from "@/lib/stats";
import { actions, useStore } from "@/lib/store";

const H = 172;
const BASE = H - 34;
const AMP = BASE - 16;
const FLIGHT = 760;

const easeOut = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-9 * p) * (1 - p));

const part = (root: HTMLElement | null, name: string) => root?.querySelector(`[data-part="${name}"]`);

/**
 * Kepala Beranda: angka besar di atas cakrawala.
 *
 * Daratan putih adalah total pengeluaran yang naik dari tanggal 1 sampai hari
 * ini, bukit pucat di belakangnya bulan lalu, garis titik perkiraan akhir
 * bulan. Geser jari di atasnya untuk melihat hari mana pun.
 *
 * SVG-nya dipasang sekali oleh React; setelah itu hanya atributnya yang
 * ditulis langsung setiap frame, supaya gerakan tidak memicu render ulang.
 */
export function HorizonHero({ now }: { now: Date }) {
  const { state } = useStore();
  const { privacy, heroMetric } = state.settings;
  const reduced = useReducedMotion();

  const data = useMemo(() => horizonData(state, now), [state, now]);
  const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const totals = useMemo(() => monthTotals(state.transactions, key), [state.transactions, key]);
  const balance = liquidBalance(state);
  const aside = totalSaved(state.goals);
  const metric = getHeroMetric(heroMetric);
  const value = metric.value({ balance, income: totals.income, expense: totals.expense, net: totals.net, budgetRemaining: 0, budgetLimit: 0 });

  const [day, setDay] = useState<number | null>(null);
  const month = monthName(now.getMonth());
  const prevMonth = monthName((now.getMonth() + 11) % 12);
  const hasPrev = data.prev[data.prev.length - 1] > 0;
  const label = heroMetric === "keluar" ? tr("Pengeluaran {v0}", { v0: month }) : metric.scope === "month" ? `${metric.label}, ${month}` : metric.label;
  const money = (n: number) => (privacy ? "Rp •••••" : formatIDR(Math.round(n)));

  function compare(): string {
    if (heroMetric === "saldo" && aside > 0) return tr("{v0} disisihkan di Tabungan versi lama, tidak dihitung di saldo.", { v0: money(aside) });
    if (!state.transactions.length) return tr("Daratan ini naik setiap uang keluar.");
    if (heroMetric !== "keluar") return tr("Keluar {v0} bulan ini", { v0: money(totals.expense) });
    if (!hasPrev) return state.transactions.some((t) => t.date < `${key}-01`) ? tr("Belum ada catatan di {v0} untuk dibandingkan.", { v0: prevMonth }) : tr("Bulan pertamamu. Bukitnya mulai dari sini.");
    const diff = data.now[data.today] - data.prev[Math.min(data.today, data.prev.length - 1)];
    return tr(diff > 0 ? "{v0} lebih banyak dari {v1} di tanggal {v2}" : "{v0} lebih sedikit dari {v1} di tanggal {v2}", {
      v0: money(Math.abs(diff)),
      v1: prevMonth,
      v2: data.today,
    });
  }

  /* ---- Menggambar ---- */
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  /** Yang sedang terlihat, supaya animasi berikutnya berangkat dari sini. */
  const seen = useRef<{ data: HorizonData; value: number } | null>(null);
  const hold = useRef(0);
  const run = useRef(0);

  const draw = useCallback((d: HorizonData, at: number, k = 1) => {
    const W = box.current?.clientWidth;
    if (!W) return;
    const x = (i: number) => (i / d.days) * W;
    const y = (v: number) => BASE - ((v * k) / d.max) * AMP;
    const set = (name: string, attrs: Record<string, string | number>) => {
      const node = part(box.current, name);
      for (const a in attrs) node?.setAttribute(a, String(attrs[a]));
    };
    const land: Pt[] = d.now.map((v, i) => [x(i), y(v)]);
    const path = curve(land);
    const ax = Math.min(W - 9, Math.max(9, x(at)));
    const ay = onCurve(land, at);
    const away = Math.min(1, Math.max(0, (d.today - at) * 1.5));
    const last = d.prev[d.prev.length - 1];
    set("prev", { d: last ? `${curve(d.prev.map((v, i) => [(i / (d.prev.length - 1)) * W, y(v)]))}V${H}H0Z` : "" });
    set("land", { d: `${path}H${W + 2}V${H}H0Z` });
    set("line", { d: path });
    set("ahead", { d: d.today < d.days ? `M${x(d.today)} ${y(d.now[d.today])}L${W} ${y(d.end)}` : "" });
    set("rule", { d: `M${ax} 0V${BASE + 8}`, opacity: away });
    // Nama bulan lalu di ujung kanan bukitnya. Kalau tertabrak titik hari ini, turun ke daratan di bawahnya.
    const nameY = Math.max(20, y(last) + (d.end > last ? 16 : -8));
    const hit = ax > W - 110 && Math.abs(nameY - 4 - ay) < 30;
    set("name", { x: W - 20, y: hit ? ay + 34 : nameY, opacity: last ? 1 - away : 0 });
    set("stroke", { x2: W });
    set("clip", { width: W + 40 });
    for (const n of ["glow", "halo", "dot"]) set(n, { cx: ax, cy: ay });
  }, []);

  const write = useCallback(
    (n: number) => {
      if (text.current) text.current.textContent = privacy ? "•••••" : `${n < 0 ? "−" : ""}${plain(Math.abs(n))}`;
    },
    [privacy],
  );

  /* Pertama kali tumbuh dari nol, sesudahnya bergerak dari keadaan terakhir. */
  useLayoutEffect(() => {
    const from = seen.current;
    const opening = !from && !document.documentElement.classList.contains("dp-seen");
    const settle = () => {
      seen.current = { data, value };
      draw(data, data.today);
      write(value);
    };
    if (reduced || (!from && !opening) || (from && from.data === data && from.value === value)) {
      settle();
      return;
    }
    if (opening) {
      draw(data, data.today, 0);
      write(0);
    }
    const id = ++run.current;
    const start = Math.max(performance.now(), hold.current);
    const span = opening ? 1100 : 900;
    let raf = 0;
    const step = (t: number) => {
      if (id !== run.current) return;
      const k = easeOut(Math.max(0, Math.min(1, (t - start) / span)));
      if (opening) {
        draw(data, data.today, k);
        write(value * k);
      } else if (from && t >= start) {
        const mix = (a = 0, b: number) => a + (b - a) * k;
        const between = { ...data, now: data.now.map((v, i) => mix(from.data.now[i], v)), end: mix(from.data.end, data.end), max: mix(from.data.max, data.max) };
        seen.current = { data: between, value: mix(from.value, value) };
        draw(between, data.today);
        write(seen.current.value);
      }
      if (t < start + span) raf = requestAnimationFrame(step);
      else settle();
    };
    raf = requestAnimationFrame(step);
    // Terpotong perubahan berikutnya: animasi baru melanjutkan dari `seen`.
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [data, value, reduced, draw, write]);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    let first = true;
    const ro = new ResizeObserver(() => {
      // Panggilan pertama datang saat dipasang; biarkan animasi pembukaan jalan.
      if (first) first = false;
      else if (seen.current) draw(seen.current.data, seen.current.data.today);
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [draw]);

  /* ---- Geser untuk melihat hari ---- */
  const scrub = useRef({ on: false, raf: 0, target: 0, at: 0, shown: 0, last: 0, day: 0 });
  const aim = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    scrub.current.target = Math.max(1, Math.min(data.today, ((clientX - r.left) / r.width) * data.days));
  };
  const glide = (t: number) => {
    const s = scrub.current;
    if (!box.current) return;
    const dt = Math.min(48, t - s.last);
    s.last = t;
    s.at += (s.target - s.at) * (reduced ? 1 : 1 - Math.exp(-dt / (s.on ? 48 : 110)));
    const d = Math.max(1, Math.round(s.at));
    const goal = s.on ? data.now[d] : value;
    s.shown += (goal - s.shown) * (reduced ? 1 : 1 - Math.exp(-dt / 50));
    draw(data, s.at);
    write(Math.abs(goal - s.shown) < 500 ? goal : s.shown);
    if (s.on && d !== s.day) {
      s.day = d;
      setDay(d);
    }
    if (s.on || Math.abs(s.target - s.at) > 0.004 || Math.abs(goal - s.shown) >= 500) s.raf = requestAnimationFrame(glide);
    else {
      s.raf = 0;
      draw(data, data.today);
      write(value);
    }
  };
  const release = () => {
    const s = scrub.current;
    if (!s.on) return;
    s.on = false;
    s.target = data.today;
    setDay(null);
  };
  useEffect(() => {
    const s = scrub.current;
    return () => cancelAnimationFrame(s.raf);
  }, []);

  /* ---- Nominal baru terbang ke titik hari ini ---- */
  useEffect(() => {
    let token: HTMLElement | null = null;
    let timer = 0;
    const onSaved = (e: Event) => {
      const d = (e as CustomEvent<TxSavedDetail>).detail;
      const node = box.current;
      if (!node || !d.full || !d.origin || reduced) return;
      const r = node.getBoundingClientRect();
      if (r.bottom < 60) return;
      d.handled = true;
      hold.current = performance.now() + (d.delay ?? 0) + FLIGHT;
      timer = window.setTimeout(() => {
        const dot = part(node, "dot");
        token = document.createElement("div");
        token.className = "hz-token";
        token.textContent = `${d.type === "in" ? "+" : ""}${privacy ? "Rp •••••" : formatIDR(d.amount)}`;
        document.body.append(token);
        const w = token.offsetWidth / 2;
        const x0 = d.origin!.x - w;
        const y0 = d.origin!.y;
        const x1 = r.left + Number(dot?.getAttribute("cx") ?? 0) - w;
        const y1 = r.top + Number(dot?.getAttribute("cy") ?? 0) - 18;
        const cx = x0 * 0.75 + x1 * 0.25;
        const cy = Math.min(y0, y1) - 60;
        const frames = Array.from({ length: 25 }, (_, i) => {
          const t = i / 24;
          const u = 1 - t;
          return {
            transform: `translate(${u * u * x0 + 2 * u * t * cx + t * t * x1}px, ${u * u * y0 + 2 * u * t * cy + t * t * y1}px) scale(${1 - 0.55 * t * t})`,
            opacity: Math.min(1, t * 6) * (t > 0.85 ? ((1 - t) / 0.15) * 0.7 + 0.3 : 1),
          };
        });
        const flown = token;
        token.animate(frames, { duration: FLIGHT, easing: "cubic-bezier(.45,.05,.25,1)" }).onfinish = () => flown.remove();
      }, d.delay ?? 0);
    };
    window.addEventListener(TX_SAVED, onSaved);
    return () => {
      window.removeEventListener(TX_SAVED, onSaved);
      window.clearTimeout(timer);
      token?.remove();
    };
  }, [privacy, reduced]);

  /* ---- Ringkasan di topbar setelah kepala tergulir ---- */
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => {
    publishHero({ label: heroLabel(metric, key), text: privacy ? "Rp •••••" : `${value < 0 ? "−" : ""}${formatIDR(Math.abs(value))}`, mounted: true });
  }, [metric, key, value, privacy]);
  useEffect(() => {
    const node = head.current;
    if (!node) return;
    const io = new IntersectionObserver(([e]) => publishHero({ visible: e.isIntersecting }), { rootMargin: "-64px 0px 0px 0px" });
    io.observe(node);
    return () => {
      io.disconnect();
      resetHero();
    };
  }, []);

  return (
    <>
      <section className="hz-sky">
        <div ref={head} className="hz-front">
          <div className="hz-lab">
            <span>{day !== null && day !== data.today ? tr("Pengeluaran sampai {v0} {v1}", { v0: day, v1: month }) : day !== null ? tr("Pengeluaran {v0}", { v0: month }) : label}</span>
            <button
              type="button"
              className="hz-ib"
              aria-pressed={privacy}
              aria-label={privacy ? tr("Tampilkan nominal") : tr("Sembunyikan nominal")}
              onClick={() => actions.setSettings({ privacy: !privacy })}
            >
              {privacy ? <EyeOff aria-hidden className="size-[18px]" /> : <Eye aria-hidden className="size-[18px]" />}
            </button>
          </div>
          <p className="hz-big tabular-nums">
            <i>Rp</i>
            <span ref={text} data-hero-value />
          </p>
          <p className="hz-cmp">{day !== null ? tr("{v0} di hari itu", { v0: money(data.now[day] - data.now[day - 1]) }) : compare()}</p>
        </div>
        <div
          ref={box}
          className="hz-chart"
          role="img"
          aria-label={tr("Pengeluaran bulan ini hari demi hari, dengan bulan lalu di belakangnya")}
          onPointerDown={(e) => {
            if (!state.transactions.length) return;
            const s = scrub.current;
            run.current++;
            e.currentTarget.setPointerCapture(e.pointerId);
            s.on = true;
            s.day = 0;
            aim(e.clientX);
            if (!s.raf) {
              s.at = data.today;
              s.shown = value;
              s.last = performance.now();
              s.raf = requestAnimationFrame(glide);
            }
          }}
          onPointerMove={(e) => scrub.current.on && aim(e.clientX)}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <svg aria-hidden>
            <defs>
              <radialGradient id="hz-g">
                <stop stopColor="#fff" stopOpacity=".95" />
                <stop offset=".22" style={{ stopColor: "var(--sun)" }} stopOpacity=".62" />
                <stop offset=".55" style={{ stopColor: "var(--sun)" }} stopOpacity=".2" />
                <stop offset="1" style={{ stopColor: "var(--sun)" }} stopOpacity="0" />
              </radialGradient>
              <linearGradient id="hz-l" x2="0" y2="1">
                <stop stopColor="#cfe5fb" />
                <stop offset=".6" stopColor="#fff" />
              </linearGradient>
              <linearGradient id="hz-p" x2="0" y2="1">
                <stop stopColor="#fff" stopOpacity=".72" />
                <stop offset="1" stopColor="#fff" stopOpacity=".25" />
              </linearGradient>
              <linearGradient id="hz-s" data-part="stroke" gradientUnits="userSpaceOnUse" x2="390">
                <stop stopColor="#7fbdf4" />
                <stop offset=".45" stopColor="#3f8bdf" />
                <stop offset="1" stopColor="#1f5ca8" />
              </linearGradient>
              <clipPath id="hz-c">
                <rect data-part="clip" x="-20" y="-260" height={270 + BASE} />
              </clipPath>
            </defs>
            <circle data-part="glow" r="165" fill="url(#hz-g)" clipPath="url(#hz-c)" />
            <path data-part="prev" fill="url(#hz-p)" />
            <path data-part="land" fill="url(#hz-l)" />
            <path data-part="line" fill="none" stroke="url(#hz-s)" strokeWidth="2.75" strokeLinejoin="round" strokeLinecap="round" />
            <path data-part="ahead" stroke="#2f76c8" strokeOpacity=".6" strokeWidth="2" strokeDasharray=".1 6.5" strokeLinecap="round" />
            <path data-part="rule" stroke="#20374f" strokeOpacity=".3" />
            <text data-part="name" textAnchor="end">
              {prevMonth}
            </text>
            <circle data-part="halo" className="hz-halo" r="17" fill="#2f76c8" />
            <circle data-part="dot" r="7.5" fill="#0f2438" stroke="#fff" strokeWidth="3" />
          </svg>
        </div>
      </section>
      <div className="hz-axis" aria-hidden>
        <span>1 {month.slice(0, 3)}</span>
        <span>{data.days}</span>
      </div>
    </>
  );
}
