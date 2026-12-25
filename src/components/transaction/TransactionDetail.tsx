"use client";

import { ChevronLeft, Download, Pencil, Share2, Trash2 } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { getCategory } from "@/lib/categories";
import { billKey } from "@/lib/bills";
import { dateInline, formatDate, formatIDR, monthLabel, plain, todayISO, toISO } from "@/lib/format";
import { lens } from "@/lib/glass";
import { useMounted, useReducedMotion } from "@/lib/hooks";
import { revealNav } from "@/lib/hero-bus";
import { SPRING } from "@/lib/horizon";
import { useBackToClose } from "@/lib/layers";
import { actions, useStore } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useTransactionSheet } from "./TransactionSheetProvider";
import { useRecorded } from "./useRecorded";
import { tr } from "@/lib/i18n";

interface DetailApi {
  /** Buka detail transaksi; `from` adalah baris yang diketuk, asal animasi. */
  open: (tx: Transaction, from?: HTMLElement | null) => void;
}

const Ctx = createContext<DetailApi | null>(null);

export function useTransactionDetail(): DetailApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTransactionDetail must be used inside <TransactionDetailProvider>");
  return ctx;
}

const EASE_OUT = "cubic-bezier(.23,1,.32,1)";

/**
 * Layar detail transaksi.
 *
 * Dibuka dari baris mana pun: baris itu membesar menjadi layar penuh
 * (clip-path dari kotak baris ke kotak layar), lalu isinya masuk berurutan.
 * Kembali menyusut ke baris asalnya, lebih cepat dari saat membuka.
 *
 * Kepala layar (kembali, judul, bagikan) tetap di tempat saat isi digulir;
 * begitu mulai digulir ia berubah jadi kaca dan judulnya berganti nama
 * transaksi, supaya tetap jelas sedang membuka apa.
 *
 * Datanya dibaca langsung dari store berdasarkan id, jadi setelah diubah
 * lewat sheet edit, layar ini ikut berubah tanpa perlu dibuka ulang.
 */
export function TransactionDetailProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<{ id: string; from: HTMLElement | null; key: number } | null>(null);
  const [open, setOpen] = useState(false);

  const api = useMemo<DetailApi>(
    () => ({
      open: (tx, from) => {
        setCurrent({ id: tx.id, from: from ?? null, key: Date.now() });
        setOpen(true);
      },
    }),
    [],
  );

  const close = useCallback(() => setOpen(false), []);
  const gone = useCallback(() => setCurrent(null), []);

  return (
    <Ctx.Provider value={api}>
      {children}
      {current ? (
        <DetailScreen key={current.key} id={current.id} from={current.from} open={open} onClose={close} onGone={gone} />
      ) : null}
    </Ctx.Provider>
  );
}

function DetailScreen({
  id,
  from,
  open,
  onClose,
  onGone,
}: {
  id: string;
  from: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  onGone: () => void;
}) {
  const mounted = useMounted();
  const reduced = useReducedMotion();
  const { state } = useStore();
  const toast = useToast();
  const editor = useTransactionSheet();
  const detail = useTransactionDetail();
  const recorded = useRecorded();
  useBackToClose(open, onClose);
  const privacy = state.settings.privacy;

  // Simpan salinan terakhir: setelah dihapus, layar masih perlu isinya
  // selama animasi keluar.
  const live = state.transactions.find((t) => t.id === id) ?? null;
  const [last, setLast] = useState<Transaction | null>(live);
  if (live && live !== last) setLast(live);
  const tx = live ?? last;

  const rootRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [solid, setSolid] = useState(false);
  const [sharing, setSharing] = useState(false);

  const clipFrom = useCallback(() => {
    const root = rootRef.current;
    if (!root || !from || !from.isConnected) return null;
    const a = from.getBoundingClientRect();
    const b = root.getBoundingClientRect();
    // Baris di luar panel (mis. desktop, panel di tengah) → pakai pudar.
    if (a.left < b.left - 1 || a.right > b.right + 1 || a.bottom < 0 || a.top > window.innerHeight) return null;
    return `inset(${a.top - b.top}px ${b.right - a.right}px ${b.bottom - a.bottom}px ${a.left - b.left}px round 16px)`;
  }, [from]);

  /* ---- Masuk ---- */
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const start = reduced ? null : clipFrom();
    const anim = start
      ? root.animate([{ clipPath: start }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], {
          duration: 540,
          easing: SPRING,
        })
      : root.animate(
          reduced
            ? [{ opacity: 0 }, { opacity: 1 }]
            : [
                { opacity: 0, transform: "scale(.98)" },
                { opacity: 1, transform: "none" },
              ],
          { duration: reduced ? 150 : 260, easing: EASE_OUT },
        );
    void anim;
    backRef.current?.focus({ preventScroll: true });
    return lens(backRef.current);
    // Sekali saat dipasang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- Keluar ---- */
  useEffect(() => {
    if (open) return;
    const root = rootRef.current;
    if (!root) {
      onGone();
      return;
    }
    const end = reduced ? null : clipFrom();
    const anim = end
      ? root.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: end }], {
          duration: 400,
          easing: SPRING,
          fill: "forwards",
        })
      : root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduced ? 120 : 200, easing: EASE_OUT, fill: "forwards" });
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (from?.isConnected) from.focus({ preventScroll: true });
      revealNav();
      onGone();
    };
    anim.onfinish = finish;
    const safety = window.setTimeout(finish, 600);
    return () => window.clearTimeout(safety);
  }, [open, reduced, clipFrom, from, onGone]);

  /* ---- Gulir halaman di belakang dikunci, Escape menutup ---- */
  useEffect(() => {
    if (!open) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      // Sheet edit/bagikan punya Escape-nya sendiri; jangan tutup dua lapis.
      if (e.key === "Escape" && !document.querySelector('[role="dialog"][aria-modal="true"]')) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const similar = useMemo(() => (tx ? findSimilar(tx, state.transactions) : []), [tx, state.transactions]);

  if (!mounted || !tx) return null;

  const cat = getCategory(tx.categoryId);
  const income = tx.type === "in";
  const title = tx.note || cat.label;
  const amount = plain(tx.amount);
  const cut = amount.lastIndexOf(".");

  function remove() {
    if (!tx) return;
    const snapshot = tx;
    onClose();
    window.setTimeout(
      () => {
        actions.deleteTransaction(snapshot.id);
        toast.show(tr("{v0} dihapus", { v0: title }), {
          action: { label: tr("Urungkan"), onClick: () => actions.restoreTransaction(snapshot) },
        });
      },
      reduced ? 0 : 300,
    );
  }

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="false"
      aria-label={tr("Detail transaksi {v0}", { v0: title })}
      className={cn("fixed inset-0 z-40 bg-white lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[440px] lg:shadow-float", !open && "pointer-events-none")}
    >
      <div className="hz-det-head dp-safe-top" data-solid={solid || undefined}>
        <div className="flex h-16 items-center gap-2 px-4">
          <button ref={backRef} type="button" onClick={onClose} aria-label={tr("Kembali")} className="hz-ib zg">
            <ChevronLeft aria-hidden className="size-[22px]" />
          </button>
          <span className="min-w-0 flex-1 truncate text-center text-[15px] font-semibold text-ink">{title}</span>
          <button ref={lens} type="button" onClick={() => setSharing(true)} aria-label={tr("Bagikan sebagai gambar")} className="hz-ib zg">
            <Share2 aria-hidden className="size-[18px]" />
          </button>
        </div>
      </div>

      <div onScroll={(e) => setSolid(e.currentTarget.scrollTop > 40)} className="dp-no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain pb-32">
        <div className="hz-skybg hz-det-sky">
          <div className="mx-auto max-w-app">
            <p className="hz-da hz-in-up">
              <i>{income ? "+" : ""}Rp</i>
              {privacy ? (
                "•••••"
              ) : cut > 0 ? (
                <>
                  {amount.slice(0, cut)}
                  <s>{amount.slice(cut)}</s>
                </>
              ) : (
                amount
              )}
            </p>
            <h2 className="hz-in-up mt-2.5 text-[17px] font-semibold text-ink" style={{ ["--i" as string]: 1 }}>
              {title}
            </h2>
            <p className="hz-in-up mt-1 text-[13px] text-[var(--sky-ink)]" style={{ ["--i" as string]: 2 }}>
              {cat.label}, {dateInline(tx.date)}
              {recordedTime(tx)}
            </p>
            <Trail tx={tx} list={similar} />
          </div>
        </div>

        <div className="mx-auto max-w-app px-5">
          <p className="hz-in-up my-4 text-[15px] leading-relaxed text-ink" style={{ ["--i" as string]: 3 }}>
            {privacy ? tr("Nominal sedang disembunyikan.") : <Context tx={tx} list={similar} />}
          </p>
          {similar
            .filter((t) => t.id !== tx.id)
            .slice(0, 6)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                className="hz-row"
                style={{ borderRadius: 0, borderTop: "1px solid #e6edf5" }}
                onClick={(e) => detail.open(t, e.currentTarget)}
              >
                <span className="n first-letter:uppercase">{dateInline(t.date)}</span>
                <span className="a">{plain(t.amount, privacy)}</span>
              </button>
            ))}
        </div>
      </div>

      <div className="hz-det-foot">
        {income ? (
          <button type="button" className="hz-bt zg zg-blue zg-wide" onClick={() => editor.open(tx)}>
            <Pencil aria-hidden className="size-[17px]" />
            {tr("Ubah")}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="hz-bt zg zg-blue zg-wide"
              onClick={() => {
                onClose();
                recorded({ type: tx.type, amount: tx.amount, categoryId: tx.categoryId, note: tx.note, date: todayISO() });
              }}
            >
              {tr("Catat lagi hari ini")}
            </button>
            <button type="button" className="hz-bt zg" aria-label={tr("Ubah transaksi")} onClick={() => editor.open(tx)}>
              <Pencil aria-hidden className="size-[18px]" />
            </button>
          </>
        )}
        <button type="button" className="hz-bt zg" data-bad aria-label={tr("Hapus transaksi")} onClick={remove}>
          <Trash2 aria-hidden className="size-[18px]" />
        </button>
      </div>

      <ShareSheet open={sharing} onClose={() => setSharing(false)} tx={tx} privacy={privacy} />
    </div>,
    document.body,
  );
}

/** Jam hanya ditampilkan kalau dicatat di hari yang sama; catatan susulan tidak punya jam yang benar. */
function recordedTime(tx: Transaction): string {
  if (!tx.createdAt) return "";
  const d = new Date(tx.createdAt);
  if (toISO(d) !== tx.date) return "";
  return `, ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Belanja yang sama sebelumnya: catatan sama, atau kategori sama kalau tanpa catatan. Terbaru dulu. */
function findSimilar(tx: Transaction, all: Transaction[]): Transaction[] {
  const key = billKey(tx);
  return all
    .filter((t) => t.type === tx.type && billKey(t) === key && (key || t.categoryId === tx.categoryId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
}

/** Batang nominal dari waktu ke waktu; yang sedang dibuka berwarna biru. */
function Trail({ tx, list }: { tx: Transaction; list: Transaction[] }) {
  const at = list.findIndex((t) => t.id === tx.id);
  const from = Math.max(0, Math.min(at - 12, list.length - 24));
  const shown = list.slice(from, from + 24).reverse();
  const max = Math.max(1, ...shown.map((t) => t.amount));
  return (
    <div aria-hidden className="mt-5 flex h-[104px] items-end justify-center gap-[3px]">
      {shown.map((t, i) => (
        <i
          key={t.id}
          className="hz-grow max-w-[26px] flex-1 rounded-t-[5px]"
          style={{
            ["--i" as string]: i * 1.5,
            height: `${16 + (t.amount / max) * 84}%`,
            background: t.id === tx.id ? "linear-gradient(#5ea6ec, #2566b4)" : "rgba(255,255,255,.75)",
          }}
        />
      ))}
    </div>
  );
}

function Context({ tx, list }: { tx: Transaction; list: Transaction[] }) {
  const key = tx.date.slice(0, 7);
  const month = list.filter((t) => t.date.startsWith(key));
  const sum = (xs: Transaction[]) => xs.reduce((s, t) => s + t.amount, 0);
  if (list.length < 2) return tr("Pertama kali kamu mencatat ini.");
  const usual = formatIDR(Math.round(sum(list) / list.length / 1000) * 1000);
  return (
    <>
      {month.length === 1
        ? tr("Satu-satunya di {v0}.", { v0: monthLabel(key) })
        : tr("{v0} kali di {v1}, totalnya {v2}.", { v0: month.length, v1: monthLabel(key), v2: formatIDR(sum(month)) })}{" "}
      {tr("Biasanya sekitar {v0}.", { v0: usual })}
    </>
  );
}

/* ==========================================================================
   Bagikan sebagai gambar
   ========================================================================== */

function ShareSheet({
  open,
  onClose,
  tx,
  privacy,
}: {
  open: boolean;
  onClose: () => void;
  tx: Transaction;
  privacy: boolean;
}) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    let made: string | null = null;
    void drawReceipt(tx, privacy).then((blob) => {
      if (!alive || !blob) return;
      blobRef.current = blob;
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [open, tx, privacy]);

  const fileName = `zwallet-${tx.date}-${(tx.note || getCategory(tx.categoryId).label).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}.png`;

  function save() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    toast.success(tr("Gambar disimpan"));
    onClose();
  }

  async function share() {
    const blob = blobRef.current;
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: tr("Transaksi ZWallet") });
        onClose();
      } catch {
        /* dibatalkan pengguna */
      }
      return;
    }
    save();
  }

  return (
    <Sheet open={open} onClose={onClose} title={tr("Bagikan sebagai gambar")} description={tr("Struk sederhana tanpa data lain dari aplikasimu.")}>
      <div className="pb-2">
        <div className="grid aspect-[4/5] place-items-center overflow-hidden rounded-[20px] bg-surface-2">
          {url ? (
            /* eslint-disable-next-line @next/next/no-img-element -- blob lokal hasil canvas */
            <img src={url} alt={tr("Pratinjau struk transaksi")} className="size-full object-contain" />
          ) : (
            <span className="text-[13px] text-ink-muted">{tr("Menyiapkan gambar…")}</span>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button variant="secondary" size="lg" onClick={save} disabled={!url}>
            <Download aria-hidden className="size-4" />
            {tr("Simpan")}
          </Button>
          <Button size="lg" onClick={share} disabled={!url}>
            <Share2 aria-hidden className="size-4" />
            {tr("Bagikan")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/**
 * Struk 1080 × 1350 digambar ke canvas: langit biru di atas, nama, nominal,
 * tanggal, dan kategori. Warnanya tetap (bukan token tema) supaya gambar yang
 * dibagikan selalu sama apa pun tema pengirimnya.
 */
async function drawReceipt(tx: Transaction, privacy: boolean): Promise<Blob | null> {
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
  const cat = getCategory(tx.categoryId);
  const income = tx.type === "in";

  const sky = g.createLinearGradient(0, 0, 0, 760);
  sky.addColorStop(0, "#8cc4f5");
  sky.addColorStop(0.25, "#a7d2f7");
  sky.addColorStop(0.55, "#cfe6fb");
  sky.addColorStop(0.8, "#eaf4fd");
  sky.addColorStop(1, "#ffffff");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, 760);
  g.fillStyle = "rgba(255,255,255,0.55)";
  for (let y = 10; y < 420; y += 20) for (let x = 10; x < W; x += 20) g.fillRect(x, y, 3, 3);

  g.textAlign = "center";
  g.fillStyle = "#0f2438";
  g.font = `600 40px ${font}`;
  g.fillText("ZWallet", W / 2, 120);

  // Kotak ikon kategori: huruf awal kategori di atas putih.
  g.fillStyle = "#ffffff";
  roundRect(g, W / 2 - 90, 220, 180, 180, 52);
  g.fill();
  g.fillStyle = "#2f76c8";
  g.font = `700 84px ${font}`;
  g.fillText(cat.label.charAt(0).toUpperCase(), W / 2, 340);

  g.fillStyle = "#0f2438";
  g.font = `600 58px ${font}`;
  g.fillText(clip(g, tx.note || cat.label, W - 160), W / 2, 500);
  g.fillStyle = "#4a5d73";
  g.font = `500 38px ${font}`;
  g.fillText(cat.label, W / 2, 560);

  g.fillStyle = "#0f2438";
  g.font = `700 104px ${font}`;
  g.fillText(privacy ? "Rp ••••••" : `${income ? "+" : "−"} ${formatIDR(tx.amount)}`, W / 2, 710);

  g.fillStyle = "#f3f6fa";
  roundRect(g, 90, 800, W - 180, 330, 48);
  g.fill();
  g.textAlign = "left";
  const rows: Array<[string, string]> = [
    [tr("Tanggal"), formatDate(tx.date)],
    [tr("Jenis"), income ? tr("Pemasukan") : tr("Pengeluaran")],
    [tr("Kategori"), cat.label],
  ];
  rows.forEach(([k, v], i) => {
    const y = 890 + i * 100;
    g.fillStyle = "#4a5d73";
    g.font = `500 36px ${font}`;
    g.textAlign = "left";
    g.fillText(k, 140, y);
    g.fillStyle = "#0f2438";
    g.font = `600 36px ${font}`;
    g.textAlign = "right";
    g.fillText(v, W - 140, y);
  });

  g.textAlign = "center";
  g.fillStyle = "#5a6d84";
  g.font = `500 30px ${font}`;
  g.fillText(tr("Dicatat dengan ZWallet"), W / 2, 1250);

  return new Promise((resolve) => c.toBlob(resolve, "image/png"));
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function clip(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}
