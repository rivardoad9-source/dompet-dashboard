"use client";

import { Check, ChevronLeft, Download, Pencil, Share2, Trash2, TrendingUp } from "lucide-react";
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
import { formatDate, formatDateHuman, formatIDR, MASK, monthKey, monthLabel } from "@/lib/format";
import { useMounted, useReducedMotion } from "@/lib/hooks";
import { revealNav } from "@/lib/hero-bus";
import { budgetSummary, monthTotals } from "@/lib/stats";
import { actions, useStore } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useTransactionSheet } from "./TransactionSheetProvider";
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

const SHEET_IN = "cubic-bezier(.32,.72,0,1)";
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
  const privacy = state.settings.privacy;

  // Simpan salinan terakhir: setelah dihapus, layar masih perlu isinya
  // selama animasi keluar.
  const live = state.transactions.find((t) => t.id === id) ?? null;
  const [last, setLast] = useState<Transaction | null>(live);
  if (live && live !== last) setLast(live);
  const tx = live ?? last;

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [solid, setSolid] = useState(false);
  const [armed, setArmed] = useState(false);
  const [entered, setEntered] = useState(false);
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
          duration: 440,
          easing: SHEET_IN,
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
    const t = window.setTimeout(() => setEntered(true), 16);
    backRef.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(t);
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
    setEntered(false);
    const end = reduced ? null : clipFrom();
    const anim = end
      ? root.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: end }], {
          duration: 280,
          easing: EASE_OUT,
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

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const info = useMemo(() => (tx ? buildInsight(tx, state) : null), [tx, state]);

  if (!mounted || !tx || !info) return null;

  const cat = getCategory(tx.categoryId);
  const Icon = cat.icon;
  const income = tx.type === "in";
  const title = tx.note || cat.label;
  const amountText = `${income ? "+" : "−"} ${formatIDR(tx.amount)}`;
  const cut = amountText.lastIndexOf(".");

  function remove() {
    if (!tx) return;
    const snapshot = tx;
    onClose();
    window.setTimeout(() => {
      actions.deleteTransaction(snapshot.id);
      toast.show(tr("Transaksi dihapus"), {
        tone: "success",
        action: { label: tr("Urungkan"), onClick: () => actions.restoreTransaction(snapshot) },
      });
    }, reduced ? 0 : 300);
  }

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="false"
      aria-label={tr("Detail transaksi {v0}", { v0: title })}
      data-entered={entered || undefined}
      className={cn("dp-detail fixed inset-0 z-40 lg:inset-y-0 lg:left-auto lg:right-0 lg:w-[440px] lg:shadow-float", !open && "pointer-events-none")}
    >
      <div
        className="dp-detail-head dp-safe-top absolute inset-x-0 top-0 z-[2]"
        data-solid={solid || undefined}
      >
        <div className="flex h-16 items-center gap-2 px-4">
          <button
            ref={backRef}
            type="button"
            onClick={onClose}
            aria-label={tr("Kembali")}
            className="dp-detail-btn grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition duration-150 ease-[var(--ease-out)] active:scale-90"
          >
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          <div className="relative h-6 min-w-0 flex-1 overflow-hidden text-center">
            <span className="dp-detail-t1 absolute inset-0 truncate text-[17px] font-semibold leading-6">{tr("Detail")}</span>
            <span aria-hidden className="dp-detail-t2 absolute inset-0 truncate px-2 text-[17px] font-semibold leading-6">
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSharing(true)}
            aria-label={tr("Bagikan sebagai gambar")}
            className="dp-detail-btn grid size-11 shrink-0 cursor-pointer place-items-center rounded-full transition duration-150 ease-[var(--ease-out)] active:scale-90"
          >
            <Share2 aria-hidden className="size-[18px]" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        onScroll={(e) => setSolid(e.currentTarget.scrollTop > 24)}
        className="dp-detail-scroll dp-no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain px-5 pb-36 pt-[calc(env(safe-area-inset-top)+72px)]"
      >
        <div className="dp-detail-body mx-auto max-w-app text-center">
          <span
            className="dp-detail-in dp-detail-icon mx-auto mt-2 grid size-16 place-items-center rounded-[20px] bg-white shadow-float"
            style={{ ["--i" as string]: 0, color: `var(${cat.colorVar})` }}
          >
            <Icon aria-hidden className="size-7" />
          </span>
          <h2 className="dp-detail-in mt-3 text-[20px] font-semibold tracking-tight text-ink" style={{ ["--i" as string]: 1 }}>
            {title}
          </h2>
          <p className="dp-detail-in text-[13px] text-ink-muted" style={{ ["--i" as string]: 2 }}>
            {cat.label}
          </p>
          <p
            className="dp-detail-in mt-2 text-[32px] font-bold tracking-tight tabular-nums text-ink"
            style={{ ["--i" as string]: 3 }}
          >
            {privacy ? (
              MASK
            ) : (
              <>
                {amountText.slice(0, cut)}
                <span className="opacity-45">{amountText.slice(cut)}</span>
              </>
            )}
          </p>
          <span
            className="dp-detail-in mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
            style={{
              ["--i" as string]: 4,
              color: income ? "var(--brand)" : "var(--success)",
              background: income ? "var(--brand-soft)" : "var(--success-soft)",
            }}
          >
            <Check aria-hidden className="size-3.5" strokeWidth={3} />
            {income ? tr("Uang masuk") : tr("Tercatat")}
          </span>

          <dl
            className="dp-detail-in dp-card mt-5 rounded-[20px] bg-surface px-4 py-1 text-left"
            style={{ ["--i" as string]: 5 }}
          >
            <Row label={tr("Kategori")} value={cat.label} />
            <Row label={tr("Tanggal")} value={`${formatDateHuman(tx.date)}${formatDateHuman(tx.date) === formatDate(tx.date) ? "" : ` · ${formatDate(tx.date)}`}`} />
            <Row label={tr("Jenis")} value={income ? tr("Pemasukan") : tr("Pengeluaran")} />
            <Row label={tr("Dicatat")} value={recordedAt(tx.createdAt)} />
            <Row label={tr("Catatan")} value={tx.note || tr("Tanpa catatan")} />
          </dl>

          <div
            className="dp-detail-in mt-3 rounded-[20px] p-4 text-left"
            style={{ ["--i" as string]: 6, background: "var(--brand-soft)" }}
          >
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-brand">
              <TrendingUp aria-hidden className="size-4" />
              {tr("Insight {v0}", { v0: monthLabel(monthKey(tx.date)) })}
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-ink">{privacy ? tr("Nominal sedang disembunyikan.") : info}</p>
          </div>
        </div>
      </div>

      <div className="dp-detail-foot dp-safe-bottom absolute inset-x-0 bottom-0 z-[2] px-5 pt-4">
        <div className="mx-auto flex max-w-app gap-2.5 pb-5">
          <button
            type="button"
            onClick={() => (armed ? remove() : setArmed(true))}
            aria-label={armed ? tr("Ketuk lagi untuk menghapus transaksi") : tr("Hapus transaksi")}
            className={cn(
              "dp-del flex h-[52px] shrink-0 cursor-pointer items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-full text-[15px] font-semibold active:scale-95",
              armed ? "w-full" : "w-[52px]",
            )}
            data-armed={armed || undefined}
          >
            <Trash2 aria-hidden className="size-5 shrink-0" />
            {armed ? <span>{tr("Ketuk lagi untuk hapus")}</span> : null}
          </button>
          {armed ? null : (
            <Button size="lg" className="h-[52px] flex-1 rounded-[18px] text-[15px]" onClick={() => editor.open(tx)}>
              <Pencil aria-hidden className="size-[17px]" />
              {tr("Ubah transaksi")}
            </Button>
          )}
        </div>
      </div>

      <ShareSheet open={sharing} onClose={() => setSharing(false)} tx={tx} privacy={privacy} />
    </div>,
    document.body,
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-t border-line py-3 text-[13px] first:border-t-0">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold text-ink">{value}</dd>
    </div>
  );
}

function recordedAt(ms: number): string {
  if (!ms) return tr("Tidak diketahui");
  const d = new Date(ms);
  return `${formatDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)}, ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
}

/** Satu kalimat konteks: seberapa besar transaksi ini di bulannya. */
function buildInsight(tx: Transaction, state: ReturnType<typeof useStore>["state"]): string {
  const key = monthKey(tx.date);
  const totals = monthTotals(state.transactions, key);
  if (tx.type === "in") {
    const share = totals.income ? Math.round((tx.amount / totals.income) * 100) : 100;
    return tr("{v0}% dari pemasukan {v1}, yang totalnya {v2}.", { v0: share, v1: monthLabel(key), v2: formatIDR(totals.income) });
  }
  const share = totals.expense ? Math.round((tx.amount / totals.expense) * 100) : 100;
  const row = budgetSummary(state.transactions, state.budgets, key).rows.find((r) => r.categoryId === tx.categoryId);
  const base = tr("{v0}% dari pengeluaran {v1}.", { v0: share, v1: monthLabel(key) });
  if (!row || !row.limit) return tr("{v0} Kategori ini belum punya plafon.", { v0: base });
  return tr("{v0} Plafon {v1} terpakai {v2}% ({v3} dari {v4}).", { v0: base, v1: getCategory(tx.categoryId).label, v2: Math.round((row.spent / row.limit) * 100), v3: formatIDR(row.spent), v4: formatIDR(row.limit) });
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

  const fileName = `dompet-${tx.date}-${(tx.note || getCategory(tx.categoryId).label).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}.png`;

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
        await navigator.share({ files: [file], title: tr("Transaksi Dompet") });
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
  g.fillText("Dompet", W / 2, 120);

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
  g.fillText("Dicatat di Dompet", W / 2, 1250);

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
