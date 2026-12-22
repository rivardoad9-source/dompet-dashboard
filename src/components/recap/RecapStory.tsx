"use client";

import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { monthRecap, type MonthRecap } from "@/lib/bills";
import { getCategory, shortLabel } from "@/lib/categories";
import { formatIDR, monthName } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import { curve, ridge, SPRING, type Pt } from "@/lib/horizon";
import { dateLocale, tr } from "@/lib/i18n";
import { useBackToClose } from "@/lib/layers";
import { useStore } from "@/lib/store";
import { LogoMark } from "@/components/shell/Logo";
import { useToast } from "@/components/ui/Toast";

const DURATION = 5600;
/** Tinggi daratan di setiap kartu: turun di kartu yang butuh ruang teks. */
const HEIGHT = [0.78, 0.62, 0.34, 0.86, 0.5, 0.4];
const SUMMIT = 3;

const money = (n: number, privacy: boolean) => (privacy ? "Rp •••••" : formatIDR(Math.round(n)));

function monthTitle(key: string, withYear = false) {
  const [y, m] = key.split("-").map(Number);
  return withYear ? new Date(y, m - 1, 1).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" }) : monthName(m - 1);
}

function buildSlides(r: MonthRecap, privacy: boolean, onShare: () => void, onSave: () => void): { body: ReactNode; foot?: ReactNode }[] {
  const name = monthTitle(r.key);
  const top = r.categories[0];
  const diff = r.spent - r.prevSpent;
  const outs = r.outCount;
  const peak = r.byDay[r.biggestDay];
  const peakDate = new Date(Number(r.key.slice(0, 4)), Number(r.key.slice(5, 7)) - 1, r.biggestDay + 1);

  return [
    {
      body: (
        <>
          <p className="h">{name}</p>
          <p className="d">{tr("{v0} kali uang keluar dari dompetmu. Ini bentuk yang ditinggalkannya.", { v0: outs })}</p>
        </>
      ),
    },
    {
      body: (
        <>
          <p className="k">{tr("Kamu menghabiskan")}</p>
          <p className="h tabular-nums">{money(r.spent, privacy)}</p>
          <p className="d">
            {r.prevSpent
              ? `${tr(diff > 0 ? "{v0} lebih banyak dari {v1}." : "{v0} lebih sedikit dari {v1}.", { v0: money(Math.abs(diff), privacy), v1: monthTitle(prevKeyOf(r.key)) })} `
              : `${tr("Bulan pertamamu di ZWallet.")} `}
            {r.income > 0
              ? r.spent > r.income
                ? tr("{v0} lebih banyak dari yang masuk.", { v0: money(r.spent - r.income, privacy) })
                : tr("{v0} dari yang masuk masih tersisa.", { v0: money(r.income - r.spent, privacy) })
              : ""}
          </p>
        </>
      ),
    },
    {
      body: top ? (
        <>
          <p className="k">{tr("Di luar tagihan, paling banyak")}</p>
          <p className="h">{shortLabel(top.categoryId)}</p>
          {r.categories.slice(0, 4).map((c) => {
            const cat = getCategory(c.categoryId);
            return (
              <div key={c.categoryId} className="hz-cb">
                <div className="flex justify-between gap-3">
                  <span>{shortLabel(c.categoryId)}</span>
                  <span className="tabular-nums">{money(c.amount, privacy)}</span>
                </div>
                <i style={{ width: `${(c.amount / top.amount) * 100}%`, background: `var(${cat.colorVar})` }} />
              </div>
            );
          })}
        </>
      ) : (
        <p className="k">{tr("Belum ada belanja tercatat bulan ini.")}</p>
      ),
    },
    {
      body: (
        <>
          <p className="k">{tr("Puncaknya")}</p>
          <p className="h">{peak ? peakDate.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric" }) : tr("Belum ada")}</p>
          {peak ? (
            <p className="d">
              {r.biggestTx
                ? tr("{v0} dalam sehari, terutama {v1}.", { v0: money(peak, privacy), v1: r.biggestTx.note || getCategory(r.biggestTx.categoryId).label })
                : tr("{v0} dalam sehari.", { v0: money(peak, privacy) })}
            </p>
          ) : null}
        </>
      ),
    },
    {
      body: (
        <>
          <p className="k">{tr("Tagihan mengambil")}</p>
          <p className="h tabular-nums">{money(r.fixed, privacy)}</p>
          <p className="d">
            {tr("{v0}% dari belanja bulan ini.", { v0: r.spent ? Math.round((r.fixed / r.spent) * 100) : 0 })}{" "}
            {r.noSpendDays ? tr("Dan {v0} hari kamu tidak belanja sama sekali.", { v0: r.noSpendDays }) : tr("Setiap hari ada pengeluaran.")}
          </p>
        </>
      ),
    },
    {
      body: (
        <div className="hz-card">
          <div className="flex items-center gap-2.5 text-[15px] font-bold">
            <LogoMark size={28} />
            ZWallet
            <span className="ml-auto text-[13px] font-medium text-ink-muted">{monthTitle(r.key, true)}</span>
          </div>
          <p className="mt-5 whitespace-nowrap text-[32px] font-bold tabular-nums tracking-[-.03em]">{money(r.spent, privacy)}</p>
          <p className="text-[13px] text-[var(--sky-ink)]">{r.income ? tr("terpakai, {v0} masuk", { v0: money(r.income, privacy) }) : tr("terpakai, tidak ada yang masuk")}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-[13px] text-ink-muted">
            <span>
              {tr("Terbanyak")}
              <b className="block truncate text-[17px] text-ink">{top ? shortLabel(top.categoryId) : tr("Tidak ada")}</b>
            </span>
            <span>
              {tr("Hari tanpa belanja")}
              <b className="block text-[17px] text-ink">{r.noSpendDays}</b>
            </span>
          </div>
        </div>
      ),
      foot: (
        <div className="hz-duo absolute inset-x-4 bottom-[max(26px,env(safe-area-inset-bottom))] z-[3] mx-auto max-w-[440px]">
          <button type="button" onClick={onSave} className="hz-bt" style={{ background: "#fff" }}>
            {tr("Simpan gambar")}
          </button>
          <button type="button" onClick={onShare} className="hz-bt" style={{ background: "var(--ink)", color: "#fff" }}>
            {tr("Bagikan")}
          </button>
        </div>
      ),
    },
  ];
}

/** Daratan bulan itu di dasar layar. Tingginya bergerak halus antar kartu. */
function Land({ days, peak, index }: { days: number[]; peak: number; index: number }) {
  const reduced = useReducedMotion();
  const shape = useMemo(() => ridge(days), [days]);
  const front = useRef<SVGPathElement>(null);
  const back = useRef<SVGPathElement>(null);
  const flag = useRef<HTMLSpanElement>(null);
  const height = useRef(0);

  useLayoutEffect(() => {
    const from = height.current;
    const to = HEIGHT[index];
    const draw = (a: number) => {
      height.current = a;
      const at = (v: number) => 88 - v * a * 78;
      const x = (i: number) => (i / (shape.length - 1)) * 100;
      front.current?.setAttribute("d", `${curve(shape.map((v, i): Pt => [x(i), at(v)]))}V100H0Z`);
      back.current?.setAttribute("d", `${curve(shape.map((v, i): Pt => [x(i), at(v) - 5 + Math.sin(i / 3.1) * 2]))}V100H0Z`);
      if (flag.current) {
        flag.current.style.left = `${x(peak)}%`;
        flag.current.style.top = `${at(shape[peak])}%`;
      }
    };
    if (reduced) return draw(to);
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 800);
      draw(from + (to - from) * (p === 1 ? 1 : 1 - 2 ** (-9 * p) * (1 - p)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    draw(from);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [index, peak, reduced, shape]);

  return (
    <div aria-hidden className="hz-land">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="hz-story" x2=".3" y2="1">
            <stop stopColor="#8cc6f8" />
            <stop offset=".5" stopColor="#2f76c8" />
            <stop offset="1" stopColor="#1f5ca8" />
          </linearGradient>
        </defs>
        <path ref={back} fill="#fff" opacity=".38" />
        <path ref={front} fill="url(#hz-story)" />
      </svg>
      <span ref={flag} className="hz-flag transition-opacity duration-300" style={{ opacity: index === SUMMIT ? 1 : 0, scale: peak > shape.length * 0.8 ? "-1 1" : undefined, transformOrigin: "1px 100%" }}>
        <svg viewBox="0 0 30 36">
          <path d="M1 36V2" stroke="#0f2438" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M1 2l26 8L1 18Z" fill="#a52f4a" />
        </svg>
      </span>
    </div>
  );
}

function prevKeyOf(key: string) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Recap bulanan sebagai kartu cerita: ketuk kanan untuk lanjut, kiri untuk
 * kembali, tahan untuk jeda. Kartu terakhir bisa disimpan atau dibagikan
 * sebagai gambar.
 */
export function RecapStory({ monthKey, from, onClose }: { monthKey: string; from: HTMLElement | null; onClose: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const reduced = useReducedMotion();
  const privacy = state.settings.privacy;
  const recap = useMemo(() => monthRecap(state, monthKey), [state, monthKey]);
  const [index, setIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const barRefs = useRef<Array<HTMLElement | null>>([]);
  const elapsed = useRef(0);
  const paused = useRef(false);
  const held = useRef(false);
  const holdTimer = useRef(0);

  async function makeImage(): Promise<File | null> {
    const blob = await drawRecapCard(recap, privacy);
    if (!blob) return null;
    return new File([blob], `zwallet-recap-${monthKey}.png`, { type: "image/png" });
  }
  async function save() {
    const file = await makeImage();
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast.success(tr("Gambar disimpan"));
  }
  async function share() {
    const file = await makeImage();
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: tr("Rekap ZWallet") });
      } catch {
        /* dibatalkan pengguna */
      }
      return;
    }
    void save();
  }

  useBackToClose(true, onClose);

  const slides = buildSlides(recap, privacy, () => void share(), () => void save());
  const count = slides.length;

  const close = () => {
    const el = rootRef.current;
    if (!el || reduced) return onClose();
    el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.96)" }], {
      duration: 220,
      easing: "cubic-bezier(.23,1,.32,1)",
    }).onfinish = onClose;
  };
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });

  const go = (i: number) => {
    if (i >= count) return closeRef.current();
    elapsed.current = 0;
    setIndex(Math.max(0, i));
  };

  /* Masuk: morph dari kartu yang diketuk. */
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (reduced || !from?.isConnected) {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduced ? 120 : 280 });
      return;
    }
    const r = from.getBoundingClientRect();
    const W = window.innerWidth;
    const H = window.innerHeight;
    el.animate(
      [
        { clipPath: `inset(${r.top}px ${W - r.right}px ${H - r.bottom}px ${r.left}px round 22px)` },
        { clipPath: "inset(0px 0px 0px 0px round 0px)" },
      ],
      { duration: 560, easing: SPRING },
    );
  }, [from, reduced]);

  /* Laju otomatis dan progres bar. */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = now - last;
      last = now;
      if (!paused.current) elapsed.current += dt;
      const f = Math.min(1, elapsed.current / DURATION);
      const bar = barRefs.current[index];
      if (bar) bar.style.width = `${f * 100}%`;
      if (f >= 1 && index < count - 1) {
        elapsed.current = 0;
        setIndex(index + 1);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [index, count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  });

  const slide = slides[index];

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={tr("Rekap {v0}", { v0: monthTitle(monthKey, true) })}
      className="hz-skybg hz-story fixed inset-0 z-[70] overflow-hidden"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        holdTimer.current = window.setTimeout(() => {
          paused.current = true;
          held.current = true;
        }, 200);
      }}
      onPointerUp={() => {
        window.clearTimeout(holdTimer.current);
        paused.current = false;
      }}
      onPointerLeave={() => {
        paused.current = false;
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        if (held.current) {
          held.current = false;
          return;
        }
        const r = e.currentTarget.getBoundingClientRect();
        go(e.clientX - r.left < r.width / 3 ? index - 1 : index + 1);
      }}
    >
      <Land days={recap.byDay} peak={recap.biggestDay} index={index} />
      <div className="relative mx-auto h-full max-w-[480px]">
        <div className="hz-story-bars" aria-hidden>
          {slides.map((_, i) => (
            <i key={i}>
              <b
                ref={(el) => {
                  barRefs.current[i] = el;
                }}
                style={{ width: i < index ? "100%" : "0%" }}
              />
            </i>
          ))}
        </div>
        <button type="button" onClick={close} aria-label={tr("Tutup rekap")} className="hz-ib absolute right-2 top-[calc(env(safe-area-inset-top,0px)+24px)] z-[3]">
          <X className="size-[22px]" />
        </button>
        <div key={index} className="hz-slide" aria-live="polite">
          {slide.body}
        </div>
      </div>
      {slide.foot}
    </div>,
    document.body,
  );
}

/* ==========================================================================
   Gambar untuk dibagikan
   ========================================================================== */

async function drawRecapCard(r: MonthRecap, privacy: boolean): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return null;
  try {
    await document.fonts?.ready;
  } catch {
    /* tidak masalah */
  }
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";

  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#8cc4f5");
  sky.addColorStop(0.45, "#cfe6fb");
  sky.addColorStop(1, "#ffffff");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  const round = (x: number, y: number, w: number, h: number, rr: number) => {
    g.beginPath();
    g.roundRect(x, y, w, h, rr);
  };

  // Logo
  g.save();
  g.translate(96, 110);
  g.scale(1.5, 1.5);
  round(0, 0, 64, 64, 15);
  g.fillStyle = "#ffffff";
  g.fill();
  round(17, 24, 34, 23, 5);
  g.fillStyle = "#2f76c8";
  g.fill();
  g.beginPath();
  g.moveTo(28, 31);
  g.lineTo(40, 31);
  g.lineTo(28, 41);
  g.lineTo(40, 41);
  g.strokeStyle = "#ffffff";
  g.lineWidth = 3.2;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.stroke();
  g.restore();
  g.fillStyle = "#0f2438";
  g.font = `700 44px ${font}`;
  g.fillText("ZWallet", 214, 172);

  g.font = `700 120px ${font}`;
  g.fillText(monthTitle(r.key), 96, 400);
  g.fillStyle = "#33475c";
  g.font = `500 40px ${font}`;
  g.fillText(r.key.slice(0, 4), 100, 462);

  // Kartu putih
  round(72, 560, W - 144, 640, 48);
  g.fillStyle = "#ffffff";
  g.fill();
  const top = r.categories[0] ? getCategory(r.categories[0].categoryId).label : tr("Tidak ada");
  const cells: Array<[string, string]> = [
    [tr("Total belanja"), money(r.spent, privacy)],
    [tr("Uang masuk"), money(r.income, privacy)],
    [tr("Kategori teratas"), top],
    [tr("Hari tanpa belanja"), String(r.noSpendDays)],
  ];
  cells.forEach(([label, value], i) => {
    const x = 132 + (i % 2) * 440;
    const y = 680 + Math.floor(i / 2) * 260;
    g.fillStyle = "#4a5d73";
    g.font = `500 36px ${font}`;
    g.fillText(label, x, y);
    g.fillStyle = "#0f2438";
    g.font = `700 56px ${font}`;
    let v = value;
    while (g.measureText(v).width > 390 && v.length > 3) v = v.slice(0, -2) + "…";
    g.fillText(v, x, y + 76);
  });

  g.fillStyle = "#4a5d73";
  g.font = `500 32px ${font}`;
  g.fillText(tr("Dicatat dengan ZWallet"), 96, H - 70);

  return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
}
