"use client";

import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { monthRecap, type MonthRecap } from "@/lib/bills";
import { getCategory } from "@/lib/categories";
import { formatIDR, monthName } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import { dateLocale, tr } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { useToast } from "@/components/ui/Toast";

const DURATION = 5200;

type Tone = "blue" | "light";
interface Slide {
  tone: Tone;
  bg: string;
  body: ReactNode;
}

const money = (n: number, privacy: boolean) => (privacy ? "Rp ••••" : formatIDR(Math.round(n)));

function monthTitle(key: string, withYear = false) {
  const [y, m] = key.split("-").map(Number);
  return withYear
    ? new Date(y, m - 1, 1).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })
    : monthName(m - 1);
}

/** Angka yang berguling dari nol saat kartunya muncul. */
function CountUp({ value, privacy, prefix = "Rp " }: { value: number; privacy: boolean; prefix?: string }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (privacy && prefix) {
      el.textContent = `${prefix}••••`;
      return;
    }
    const fmt = (n: number) => `${prefix}${Math.round(n).toLocaleString("id-ID")}`;
    if (reduced) {
      el.textContent = fmt(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / 900);
      el.textContent = fmt(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, privacy, prefix, reduced]);
  return <span ref={ref}>{prefix}0</span>;
}

function buildSlides(r: MonthRecap, privacy: boolean, onShare: () => void, onSave: () => void): Slide[] {
  const name = monthTitle(r.key);
  const top = r.categories[0];
  const topCat = top ? getCategory(top.categoryId) : null;
  const TopIcon = topCat?.icon;
  const pct = top && r.everyday ? Math.round((top.amount / r.everyday) * 100) : 0;
  const diff = r.spent - r.prevSpent;
  const fixedPct = r.spent ? Math.round((r.fixed / r.spent) * 100) : 0;
  const maxDay = Math.max(1, ...r.byDay);
  const bigDate = new Date(Number(r.key.slice(0, 4)), Number(r.key.slice(5, 7)) - 1, r.biggestDay + 1);
  const isCurrent = r.daysCounted < r.byDay.length;
  const weekdays = tr("S,S,R,K,J,S,M").split(",");

  return [
    {
      tone: "blue",
      bg: "linear-gradient(165deg,#2f76c8,#4a90dc 55%,#6aaae8)",
      body: (
        <>
          <span className="zw-bigic">
            <svg viewBox="0 0 64 64" width="60" height="60" aria-hidden>
              <rect x="12" y="15" width="34" height="23" rx="5" fill="#fff" opacity=".6" transform="rotate(-9 29 26)" />
              <rect x="17" y="24" width="34" height="23" rx="5" fill="#fff" />
              <path d="M28 31h12L28 41h12" fill="none" stroke="#2f76c8" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <p className="zw-k">{tr("Rekap ZWallet")}</p>
          <p className="zw-n">{name}</p>
          <p className="zw-s">
            {isCurrent
              ? tr("{v0} transaksi sejauh ini. Begini bulanmu berjalan.", { v0: r.count })
              : tr("{v0} transaksi. Begini bulanmu berjalan.", { v0: r.count })}
          </p>
        </>
      ),
    },
    {
      tone: "light",
      bg: "linear-gradient(165deg,#cfe6fb,#eaf4fd 50%,#fff)",
      body: (
        <>
          <p className="zw-k">{tr("Kamu menghabiskan")}</p>
          <p className="zw-n">
            <CountUp value={r.spent} privacy={privacy} />
          </p>
          <p className="zw-s">
            {r.prevSpent ? (
              <>
                <b className={diff > 0 ? "text-danger" : "text-success"}>
                  {diff > 0
                    ? tr("{v0} lebih banyak", { v0: money(diff, privacy) })
                    : tr("{v0} lebih sedikit", { v0: money(-diff, privacy) })}
                </b>{" "}
                {tr("dibanding {v0}.", { v0: monthTitle(prevKeyOf(r.key)) })}
              </>
            ) : (
              tr("Bulan pertamamu di ZWallet.")
            )}
          </p>
          <p className="zw-s">
            {tr("Uang masuk: {v0}.", { v0: money(r.income, privacy) })}{" "}
            {r.income > 0 && r.spent > r.income ? (
              <b className="text-danger">{tr("{v0} lebih banyak keluar daripada masuk.", { v0: money(r.spent - r.income, privacy) })}</b>
            ) : r.income > 0 ? (
              tr("Tersisa {v0}.", { v0: money(r.income - r.spent, privacy) })
            ) : null}
          </p>
        </>
      ),
    },
    {
      tone: "blue",
      bg: "linear-gradient(165deg,#2f76c8,#3f86d4)",
      body: topCat ? (
        <>
          <span className="zw-bigic">{TopIcon ? <TopIcon className="size-10" strokeWidth={1.8} /> : null}</span>
          <p className="zw-k">{tr("Di luar tagihan, paling banyak untuk")}</p>
          <p className="zw-n zw-n-md">{topCat.label}</p>
          <p className="zw-s">{tr("{v0}% belanja harian, {v1} kali.", { v0: pct, v1: top!.count })}</p>
          <div className="mt-7 space-y-3.5">
            {r.categories.slice(0, 4).map((c, i) => (
              <div key={c.categoryId}>
                <div className="flex justify-between gap-3 text-[15px] font-semibold">
                  <span>{getCategory(c.categoryId).label}</span>
                  <span className="tabular-nums">{money(c.amount, privacy)}</span>
                </div>
                <i
                  className="zw-cbar"
                  style={{ width: `${(c.amount / r.categories[0].amount) * 100}%`, animationDelay: `${350 + i * 90}ms` }}
                />
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="zw-k">{tr("Belum ada belanja tercatat bulan ini.")}</p>
      ),
    },
    {
      tone: "light",
      bg: "linear-gradient(165deg,#eaf4fd,#fff)",
      body: (
        <>
          <p className="zw-k">{tr("Hari paling boros")}</p>
          <p className="zw-n zw-n-md">
            {r.byDay[r.biggestDay]
              ? bigDate.toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short" })
              : tr("Belum ada")}
          </p>
          {r.byDay[r.biggestDay] ? (
            <p className="zw-s">
              {money(r.byDay[r.biggestDay], privacy)}
              {r.biggestTx ? tr(", terutama {v0}.", { v0: r.biggestTx.note || getCategory(r.biggestTx.categoryId).label }) : "."}
            </p>
          ) : null}
          <div className="zw-heat" aria-hidden>
            {weekdays.map((d, i) => (
              <span key={`h${i}`}>{d}</span>
            ))}
            {Array.from({ length: r.firstWeekday }, (_, i) => (
              <i key={`e${i}`} style={{ visibility: "hidden" }} />
            ))}
            {r.byDay.map((v, i) => (
              <i
                key={i}
                className={i === r.biggestDay && v ? "zw-max" : undefined}
                style={{ "--o": (v ? 0.15 + (0.85 * v) / maxDay : 0.06).toFixed(2) } as CSSProperties}
              />
            ))}
          </div>
        </>
      ),
    },
    {
      tone: "blue",
      bg: "linear-gradient(165deg,#3f86d4,#2f76c8)",
      body: (
        <>
          <p className="zw-k">{tr("Tagihan yang dilacak menyerap")}</p>
          <p className="zw-n">
            <CountUp value={r.fixed} privacy={privacy} />
          </p>
          <p className="zw-s">{tr("{v0}% dari belanja bulan ini.", { v0: fixedPct })}</p>
          <p className="zw-k mt-10">{tr("Hari tanpa belanja")}</p>
          <p className="zw-n">
            <CountUp value={r.noSpendDays} privacy={false} prefix="" />
          </p>
          <p className="zw-s">{r.noSpendDays ? tr("Hari tenang ikut dihitung.") : tr("Setiap hari ada pengeluaran.")}</p>
        </>
      ),
    },
    {
      tone: "light",
      bg: "linear-gradient(165deg,#8cc4f5,#cfe6fb 45%,#fff)",
      body: (
        <div className="flex h-full flex-col">
          <p className="zw-k">{tr("{v0} dalam satu kartu", { v0: name })}</p>
          <div className="zw-scard">
            <div className="flex items-center gap-2 text-[15px] font-bold">
              <svg viewBox="0 0 64 64" width="26" height="26" aria-hidden>
                <rect width="64" height="64" rx="15" fill="#8cc4f5" />
                <rect x="17" y="24" width="34" height="23" rx="5" fill="#2f76c8" />
                <path d="M28 31h12L28 41h12" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              ZWallet
              <span className="ml-auto text-[13px] font-medium text-ink-muted">{monthTitle(r.key, true)}</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-4 text-[13px] text-ink-muted">
              <span>
                {tr("Total belanja")}
                <b className="block truncate text-[17px] text-ink">{money(r.spent, privacy)}</b>
              </span>
              <span>
                {tr("Uang masuk")}
                <b className="block truncate text-[17px] text-ink">{money(r.income, privacy)}</b>
              </span>
              <span>
                {tr("Kategori teratas")}
                <b className="block truncate text-[17px] text-ink">{topCat ? topCat.label : tr("Tidak ada")}</b>
              </span>
              <span>
                {tr("Hari tanpa belanja")}
                <b className="block truncate text-[17px] text-ink">{r.noSpendDays}</b>
              </span>
            </div>
          </div>
          <div className="relative z-[4] mt-auto grid grid-cols-2 gap-2.5">
            <button type="button" onClick={onSave} className="zw-btn">
              {tr("Simpan gambar")}
            </button>
            <button type="button" onClick={onShare} className="zw-btn zw-btn-pri">
              {tr("Bagikan")}
            </button>
          </div>
        </div>
      ),
    },
  ];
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
      { duration: 480, easing: "cubic-bezier(.32,.72,0,1)" },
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
      data-tone={slide.tone}
      className="zw-story fixed inset-0 z-[70] select-none overflow-hidden"
      style={{ background: slide.bg }}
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
      <div className="mx-auto h-full max-w-[480px]">
        <div className="zw-sbars">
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
        <div className="zw-shead">
          <span>{monthTitle(monthKey, true)}</span>
          <button type="button" onClick={close} aria-label={tr("Tutup rekap")}>
            <X className="size-[22px]" strokeWidth={2.2} />
          </button>
        </div>
        <div key={index} className="zw-slide">
          {slide.body}
        </div>
      </div>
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
