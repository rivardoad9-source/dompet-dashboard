"use client";

import { Layers2, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getCategory, shortLabel } from "@/lib/categories";
import { formatIDR, monthName, plain } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import { curve, type Pt } from "@/lib/horizon";
import { tr } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { byName, ROCK, SOIL_INK, soilTone, strata, type Layer } from "@/lib/strata";
import { lift, push, step, still } from "@/lib/water";
import { Sheet } from "@/components/ui/Sheet";

type Heights = Record<string, number>;

/** Lapisan terbentuk sekali setiap aplikasi dibuka, bukan setiap kembali ke Beranda. */
let formed = false;

const nameOf = (id: string) => (id === "bills" ? tr("Tagihan") : shortLabel(id === "rest" ? "lainnya" : id));
const easeOut = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-9 * p) * (1 - p));
const colorOf = (l: Layer, i: number, soil: number) => `rgb(${(l.id === "bills" ? ROCK : soilTone(i, soil)).join(" ")})`;
/** Tinggi minimum supaya lapisan kecil tetap bisa dibaca dan disentuh. */
const heightOf = (l: Layer) => 44 + l.share * 120;

/**
 * Air di bawah cakrawala: ke mana uang bulan ini pergi, lapis demi lapis.
 * Lapisan menebal saat belanja baru dicatat dan beriak saat halaman digulir.
 * Ketuk satu lapisan untuk isinya.
 */
export function Ground({ now }: { now: Date }) {
  const { state } = useStore();
  const { privacy } = state.settings;
  const reduced = useReducedMotion();
  const layers = useMemo(() => strata(state, now), [state, now]);
  const [openId, setOpenId] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<Heights | null>(null);
  const water = useRef(still());
  /** Ukuran kotak, diukur sekali: membacanya setiap frame memaksa tata letak dihitung ulang. */
  const size = useRef<[number, number] | null>(null);
  const money = (n: number) => (privacy ? "Rp •••••" : formatIDR(Math.round(n)));

  const total = layers.reduce((s, l) => s + heightOf(l), 0) + 10;
  const soil = layers.filter((l) => l.id !== "bills").length;

  const draw = useCallback(
    (h: Heights) => {
      const root = box.current;
      if (!root) return;
      const [W, H] = (size.current ??= [root.clientWidth, root.clientHeight]);
      const rippling = h === seen.current;
      const groups = root.querySelectorAll("[data-soil]");
      const rows = root.querySelectorAll<HTMLElement>("[data-layer]");
      let y = 0;
      layers.forEach((l, i) => {
        const wave = Array.from({ length: 15 }, (_, j): Pt => {
          const x = j / 14;
          return [x * W, y + Math.sin(x * 9.1 + i * 2.1) * (i ? 4.5 : 6) + (i ? 0 : 6) + lift(water.current, x, i, layers.length)];
        });
        // Cukup sampai di bawah permukaan lapisan berikutnya. Kalau semuanya sampai dasar, area yang sama dilukis berkali-kali.
        const floor = i === layers.length - 1 ? H : Math.min(H, y + (h[l.id] ?? 0) + 30);
        const d = `${curve(wave)}V${floor}H0Z`;
        groups[i]?.querySelectorAll("path").forEach((p) => p.setAttribute("d", d));
        if (rows[i] && !rippling) {
          rows[i].style.top = `${y + 5}px`;
          rows[i].style.height = `${h[l.id] ?? 0}px`;
        }
        y += h[l.id] ?? 0;
      });
      seen.current = h;
    },
    [layers],
  );

  useLayoutEffect(() => {
    const root = box.current;
    if (!root || !layers.length) return;
    size.current = null;
    const goal: Heights = Object.fromEntries(layers.map((l) => [l.id, heightOf(l)]));
    const rows = root.querySelectorAll<HTMLElement>("[data-layer]");
    const show = (k: number) => rows.forEach((r, i) => (r.style.opacity = String(Math.max(0, Math.min(1, k * 3 - 1.5 - i * 0.12)))));
    let raf = 0;
    const run = (span: number, step: (k: number) => void) => {
      const t0 = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / span);
        step(easeOut(p));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    if (reduced || (formed && !seen.current)) {
      formed = true;
      draw(goal);
      show(1);
      return;
    }
    if (formed) {
      const from = seen.current!;
      if (layers.every((l) => Math.abs((from[l.id] ?? 0) - goal[l.id]) < 0.5)) {
        draw(goal);
        return;
      }
      run(1000, (k) => draw(Object.fromEntries(layers.map((l) => [l.id, (from[l.id] ?? 0) + (goal[l.id] - (from[l.id] ?? 0)) * k]))));
      return () => cancelAnimationFrame(raf);
    }
    // Pertama kali terlihat: lapisan mengendap dari bawah satu per satu.
    const settle = (k: number) => {
      draw(Object.fromEntries(layers.map((l, i) => [l.id, goal[l.id] * k + (i === 0 ? total * (1 - k) : 0)])));
      show(k >= 1 ? 9 : k);
    };
    settle(0);
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        formed = true;
        run(1300, settle);
      },
      { threshold: 0.25 },
    );
    io.observe(root);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [layers, reduced, draw, total]);

  useEffect(() => {
    const root = box.current;
    if (!root) return;
    let width = root.clientWidth;
    const ro = new ResizeObserver(() => {
      if (root.clientWidth === width) return;
      width = root.clientWidth;
      size.current = null;
      if (seen.current) draw({ ...seen.current });
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, [draw]);

  /* Digulir: airnya terdorong, beriak, lalu tenang. Hanya berjalan selama terlihat dan bergerak. */
  useEffect(() => {
    const root = box.current;
    if (!root || reduced) return;
    let visible = false;
    let raf = 0;
    let last = 0;
    let y = window.scrollY;
    const tick = (t: number) => {
      const moving = step(water.current, Math.min(0.048, (t - last) / 1000));
      last = t;
      if (seen.current) draw(seen.current);
      raf = moving && visible ? requestAnimationFrame(tick) : 0;
    };
    const wake = (dy: number) => {
      push(water.current, dy);
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const onScroll = () => {
      const dy = window.scrollY - y;
      y = window.scrollY;
      if (visible && dy) wake(dy);
    };
    const onPress = () => wake(40);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(root);
    window.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("pointerdown", onPress, { passive: true });
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      root.removeEventListener("pointerdown", onPress);
    };
  }, [draw, reduced]);

  if (!layers.length) return null;
  const open = layers.find((l) => l.id === openId) ?? null;

  return (
    <section className="hz-blk">
      <div className="hz-bh">
        <h2>{tr("Uangnya ke mana")}</h2>
        <span className="text-[13px] text-ink-muted">{tr("{v0}, sejauh ini", { v0: monthName(now.getMonth()) })}</span>
      </div>
      <div ref={box} className="hz-ground" style={{ height: `calc(${total}px + var(--deep))`, ["--floor" as string]: colorOf(layers[layers.length - 1], layers.length - 1, soil) }}>
        <svg aria-hidden>
          <defs>
            <pattern id="hz-soil" width="26" height="20" patternUnits="userSpaceOnUse">
              <g fill="#fff" opacity=".42">
                <circle cx="4" cy="5" r="1.1" />
                <circle cx="17" cy="13" r="1.5" />
                <circle cx="23" cy="3" r=".8" />
              </g>
            </pattern>
            <pattern id="hz-deep" width="64" height="26" patternUnits="userSpaceOnUse">
              <path d="M6 8q8-5 16 0M36 19q9-5 18 0" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="1.5" strokeLinecap="round" />
            </pattern>
          </defs>
          {layers.map((l, i) => (
            <g key={l.id} data-soil>
              <path fill={colorOf(l, i, soil)} />
              <path fill={`url(#${l.id === "bills" ? "hz-deep" : "hz-soil"})`} />
            </g>
          ))}
        </svg>
        {layers.map((l) => {
          const Icon = l.id === "bills" ? ReceiptText : l.id === "rest" ? Layers2 : getCategory(l.id).icon;
          return (
            <button key={l.id} type="button" data-layer={l.id} style={{ color: l.id === "bills" ? "#fff" : SOIL_INK }} onClick={() => setOpenId(l.id)}>
              <Icon aria-hidden className="size-5 shrink-0" />
              <span>
                {nameOf(l.id)} <small>{l.share < 0.01 ? "<1" : Math.round(l.share * 100)}%</small>
              </span>
              <b className="tabular-nums">{money(l.amount)}</b>
            </button>
          );
        })}
      </div>
      <LayerSheet layer={open} now={now} money={money} privacy={privacy} onClose={() => setOpenId(null)} />
    </section>
  );
}

function LayerSheet({ layer, now, money, privacy, onClose }: { layer: Layer | null; now: Date; money: (n: number) => string; privacy: boolean; onClose: () => void }) {
  // Isi terakhir ditahan supaya animasi keluar tidak menampilkan lembar kosong.
  const [last, setLast] = useState(layer);
  if (layer && layer !== last) setLast(layer);
  const l = layer ?? last;
  if (!l) return null;
  const diff = l.amount - l.before;
  const when = { v1: monthName((now.getMonth() + 11) % 12), v2: now.getDate() };
  const label = l.id === "bills" || l.id === "rest" ? null : getCategory(l.id).label;
  return (
    <Sheet open={Boolean(layer)} onClose={onClose} title={nameOf(l.id)}>
      <p className="hz-big tabular-nums">
        <i>Rp</i>
        {plain(l.amount, privacy)}
      </p>
      <p className="mb-2 mt-0.5 text-[13px] text-ink-muted">
        {!l.before
          ? tr("Belum ada sampai tanggal {v2} di {v1}.", when)
          : diff === 0
            ? tr("Sama dengan {v1} di tanggal {v2}.", when)
            : `${tr(diff > 0 ? "{v0} lebih banyak dari {v1} di tanggal {v2}" : "{v0} lebih sedikit dari {v1} di tanggal {v2}", { v0: money(Math.abs(diff)), ...when })}.`}
      </p>
      {byName(l.items, (t) => t.note || getCategory(t.categoryId).label)
        .slice(0, 6)
        .map((g) => {
          const cat = getCategory(g.sample.categoryId);
          const Icon = cat.icon;
          return (
            <div key={g.name} className="hz-row">
              <Icon aria-hidden className="size-5" style={{ color: `var(${cat.colorVar})` }} />
              <span className="n">
                {g.name} {g.count > 1 ? <small className="text-[13px] text-ink-muted">× {g.count}</small> : null}
              </span>
              <span className="a">{plain(g.amount, privacy)}</span>
            </div>
          );
        })}
      <Link href={l.id === "bills" ? "/tagihan" : label ? `/riwayat?q=${encodeURIComponent(label)}` : "/riwayat"} className="hz-bt mb-4 mt-3" replace>
        {l.id === "bills" ? tr("Buka Tagihan") : tr("Lihat di Riwayat")}
      </Link>
    </Sheet>
  );
}
