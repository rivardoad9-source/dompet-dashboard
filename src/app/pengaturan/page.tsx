"use client";

import {
  Banknote,
  Camera,
  ChevronRight,
  Download,
  FileJson,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BACKUP_REMINDER_AFTER } from "@/lib/config";
import {
  checkPersistence,
  estimateStorage,
  readMeta,
  readUndo,
  requestPersistence,
  type PersistenceState,
  type StorageUsage,
} from "@/lib/durability";
import { exportBackupJson, shareBackupJson } from "@/lib/export";
import { dateInline, formatIDR, monthKey } from "@/lib/format";
import { cn } from "@/lib/cn";
import { getHeroMetric, HERO_METRICS } from "@/lib/hero-metrics";
import { liquidBalance, monthTotals } from "@/lib/stats";
import { STORAGE_KEY, actions, useStore } from "@/lib/store";
import { CashCount } from "@/components/horizon/CashCount";
import { AvatarCropSheet } from "@/components/shell/AvatarCropSheet";
import { ExportSheet } from "@/components/export/ExportSheet";
import { ImportSheet } from "@/components/export/ImportSheet";
import { ConfirmDialog, Skeleton } from "@/components/ui/Feedback";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { dateLocale, tr } from "@/lib/i18n";

/**
 * Pengaturan sebagai daftar bergrup, seperti Settings di ponsel: profil di
 * atas, lalu Tampilan, Data, Penyimpanan, dan satu tombol berbahaya terpisah
 * di bawah. Setiap baris satu tindakan; penjelasan panjang hanya muncul di
 * tempat yang memang butuh keputusan.
 */
export default function PengaturanPage() {
  const { state, hydrated } = useStore();
  const toast = useToast();
  const avatarRef = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<File | null>(null);
  const [confirm, setConfirm] = useState<"clear" | "demo" | null>(null);
  const [sharing, setSharing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pickingMetric, setPickingMetric] = useState(false);
  const [counting, setCounting] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const meta = useMemo(
    () => (hydrated ? readMeta() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sumbernya localStorage; jumlah transaksi dan refresh menandakan isinya berubah
    [hydrated, state.transactions.length, refresh],
  );

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-[560px] space-y-4">
        <Skeleton className="h-24 rounded-[22px]" />
        <Skeleton className="h-64 rounded-[22px]" />
        <Skeleton className="h-56 rounded-[22px]" />
      </div>
    );
  }

  const { settings, transactions } = state;
  const unbacked =
    !meta || meta.lastBackupAt === null ? transactions.length : Math.max(0, transactions.length - meta.transactionsAtBackup);
  const needsBackup = BACKUP_REMINDER_AFTER > 0 && unbacked >= BACKUP_REMINDER_AFTER;
  const lastBackup = meta?.lastBackupAt
    ? new Date(meta.lastBackupAt).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" })
    : null;

  async function sendBackup() {
    setSharing(true);
    const outcome = await shareBackupJson(state);
    setSharing(false);
    setRefresh((n) => n + 1);
    if (outcome === "shared") toast.success(tr("Backup dikirim"));
    else if (outcome === "downloaded") toast.success(tr("Backup JSON diunduh"));
  }

  return (
    <div className="mx-auto max-w-[560px] pb-4 pt-2 lg:grid lg:max-w-[1040px] lg:grid-cols-2 lg:gap-x-8">
      <div aria-hidden className="hz-setbg" />
      <div>
        {/* ---- Profil ---- */}
        <section className="flex items-center gap-4 px-1 pb-4">
          <button
            type="button"
            onClick={() => avatarRef.current?.click()}
            aria-label={settings.avatar ? tr("Ganti foto") : tr("Pilih foto")}
            className="relative shrink-0 transition active:scale-95"
          >
            {settings.avatar ? (
              /* eslint-disable-next-line @next/next/no-img-element -- data URL lokal */
              <img src={settings.avatar} alt="" className="size-16 rounded-full object-cover" />
            ) : (
              <span className="grid size-16 place-items-center rounded-full bg-white text-lg font-bold text-brand">
                {settings.name.trim().slice(0, 2).toUpperCase() || "ZW"}
              </span>
            )}
            <span className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-bg bg-ink text-white">
              <Camera className="size-3" />
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <input
              value={settings.name}
              maxLength={24}
              placeholder={tr("Nama kamu")}
              aria-label={tr("Nama panggilan")}
              onChange={(e) => actions.setSettings({ name: e.target.value })}
              className="zw-name-input -my-2 h-11 w-full bg-transparent text-[19px] font-bold tracking-tight text-ink placeholder:text-ink-faint"
            />
            <p className="mt-0.5 text-[13px] text-ink-muted">
              {tr("Datamu hanya ada di perangkat ini")}
              {settings.avatar ? (
                <>
                  {" · "}
                  <button
                    type="button"
                    className="font-semibold text-brand"
                    onClick={() => {
                      actions.setSettings({ avatar: "" });
                      toast.success(tr("Foto profil dihapus"));
                    }}
                  >
                    {tr("Hapus foto")}
                  </button>
                </>
              ) : null}
            </p>
          </div>
          <input
            ref={avatarRef}
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setCropping(file);
              e.target.value = "";
            }}
          />
        </section>

        {/* ---- Status backup: satu-satunya hal di sini yang bisa membuat data hilang ---- */}
        {transactions.length ? (
          <section className="hz-safe" data-ok={!needsBackup || undefined}>
            <b className="block text-[15px] font-semibold">
              {needsBackup ? tr("{v0} catatan hanya ada di perangkat ini", { v0: unbacked }) : lastBackup ? tr("Backup terakhir {v0}", { v0: lastBackup }) : tr("Datamu tersimpan di perangkat ini")}
            </b>
            <p className="mt-0.5 text-[13px]">
              {needsBackup
                ? tr("Kalau ponsel atau data browser hilang, catatannya ikut hilang.")
                : unbacked
                  ? tr("{v0} catatan baru sejak itu. ZWallet mengingatkan kalau sudah banyak.", { v0: unbacked })
                  : tr("Semua catatan sudah masuk backup.")}
            </p>
            <button
              type="button"
              disabled={sharing}
              onClick={() => void sendBackup()}
              className="hz-bt mt-3 w-full"
              style={needsBackup ? { background: "#5b3d05", color: "#fff" } : { background: "#fff", color: "#14573a" }}
            >
              {sharing ? tr("Menyiapkan…") : tr("Kirim backup ke diri sendiri")}
            </button>
          </section>
        ) : null}

        {/* ---- Tampilan ---- */}
        <Group title={tr("Tampilan")} i={1}>
          <Row title={tr("Angka utama di Beranda")} hint={getHeroMetric(settings.heroMetric).label} onClick={() => setPickingMetric(true)} />
          <div className="zw-set-row px-4 py-3.5">
            <p className="mb-2.5 text-[15px] font-medium text-ink">{tr("Bahasa")}</p>
            <div role="radiogroup" aria-label={tr("Bahasa")} className="flex rounded-[14px] bg-surface-2 p-[3px]">
              {(
                [
                  ["en", "English"],
                  ["id", "Bahasa Indonesia"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={settings.language === v}
                  onClick={() => actions.setSettings({ language: v })}
                  className={cn(
                    "h-9 flex-1 rounded-[11px] text-[13px] font-semibold transition-colors",
                    settings.language === v ? "bg-white text-ink shadow-soft" : "text-ink-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <SwitchRow
            title={tr("Sembunyikan nominal")}
            hint={tr("Angka rupiah diganti titik, berguna saat screenshot.")}
            checked={settings.privacy}
            onChange={(privacy) => actions.setSettings({ privacy })}
          />
        </Group>
      </div>

      <div>
        {/* ---- Data ---- */}
        <Group title={tr("Data kamu")} i={2}>
          <Row icon={Banknote} title={tr("Hitung uangmu")} hint={settings.cashCheckedAt ? tr("Terakhir cocok {v0}", { v0: dateInline(settings.cashCheckedAt) }) : tr("Cocokkan isi dompet dengan saldo")} onClick={() => setCounting(true)} />
          <Row icon={Download} title={tr("Ekspor transaksi")} hint={tr("Excel, CSV, PDF, atau gambar")} onClick={() => setExporting(true)} />
          <Row icon={Upload} title={tr("Impor dari file")} hint={tr("Backup ZWallet, Excel, CSV, atau PDF bank")} onClick={() => setImporting(true)} />
          <Row
            icon={FileJson}
            title={tr("Unduh backup saja")}
            hint={tr("Satu file .json untuk disimpan sendiri")}
            onClick={() => {
              exportBackupJson(state);
              setRefresh((n) => n + 1);
              toast.success(tr("Backup JSON diunduh"));
            }}
          />
          <Row icon={RotateCcw} title={tr("Muat data contoh")} hint={tr("Lihat aplikasi dengan transaksi contoh")} onClick={() => setConfirm("demo")} />
        </Group>

        {/* ---- Penyimpanan ---- */}
        <StorageGroup transactions={transactions.length} refresh={refresh} onUndo={() => setRefresh((n) => n + 1)} />

        {/* ---- Berbahaya ---- */}
        <section className="zw-set-card dp-rise mt-5 overflow-hidden" style={{ ["--i" as string]: 4 }}>
          <button
            type="button"
            onClick={() => setConfirm("clear")}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-danger transition-colors active:bg-danger-soft"
          >
            <Trash2 className="size-5 shrink-0" />
            <span className="text-[15px] font-semibold">{tr("Hapus semua data")}</span>
          </button>
        </section>
        <p className="mt-5 text-center text-xs text-ink-faint">{tr("ZWallet 3 · Data tersimpan di perangkat ini")}</p>
      </div>

      <AvatarCropSheet
        file={cropping}
        onClose={() => setCropping(null)}
        onError={(message) => toast.error(message)}
        onSave={(dataUrl, bytes) => {
          actions.setSettings({ avatar: dataUrl });
          setCropping(null);
          toast.success(tr("Foto profil disimpan ({v0} KB)", { v0: Math.max(1, Math.round(bytes / 1024)) }));
        }}
      />

      <CashCount open={counting} onClose={() => setCounting(false)} />
      <Sheet open={pickingMetric} onClose={() => setPickingMetric(false)} title={tr("Angka utama di Beranda")}>
        <div className="pb-4">
          <HeroMetricPicker />
        </div>
      </Sheet>

      <ImportSheet open={importing} onClose={() => setImporting(false)} />

      <ExportSheet
        open={exporting}
        onClose={() => setExporting(false)}
        transactions={transactions}
        monthKey={monthKey(new Date())}
        scopeLabel={tr("Seluruh data")}
      />

      <ConfirmDialog
        open={confirm === "clear"}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const undoable = actions.clearAll();
          setRefresh((n) => n + 1);
          if (undoable) toast.success(tr("Semua data dihapus — masih bisa diurungkan"));
          else toast.error(tr("Semua data dihapus, tapi cadangan urungkan gagal disimpan."));
        }}
        title={tr("Hapus semua data?")}
        description={tr(
          "Semua transaksi dan tagihan di perangkat ini dikosongkan. Keadaan sekarang disimpan sekali, jadi masih bisa diurungkan dari bagian Penyimpanan. Backup JSON tetap pengaman paling andal.",
        )}
        confirmLabel={tr("Hapus semua")}
      />

      <ConfirmDialog
        open={confirm === "demo"}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const undoable = actions.loadDemoData();
          setRefresh((n) => n + 1);
          if (undoable) toast.success(tr("Data demo dimuat — masih bisa diurungkan"));
          else toast.error(tr("Data demo dimuat, tapi cadangan urungkan gagal disimpan."));
        }}
        title={tr("Muat data contoh?")}
        description={tr("Data kamu saat ini diganti dengan transaksi contoh 6 bulan. Masih bisa diurungkan dari bagian Penyimpanan.")}
        confirmLabel={tr("Muat contoh")}
        destructive={false}
      />
    </div>
  );
}

/* ==========================================================================
   Bagian-bagian daftar
   ========================================================================== */

function Group({ title, i, children }: { title: string; i: number; children: ReactNode }) {
  return (
    <section className="dp-rise mt-6" style={{ ["--i" as string]: i }}>
      <h2 className="mb-2 px-4 text-[13px] font-semibold text-ink-muted">{title}</h2>
      <div className="zw-set-card overflow-hidden">{children}</div>
    </section>
  );
}

function Row({
  icon: Icon,
  title,
  hint,
  hintTone,
  onClick,
  trailing,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  hintTone?: "warn";
  onClick?: () => void;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      {Icon ? <Icon className="size-5 shrink-0 text-ink-muted" strokeWidth={1.9} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{title}</span>
        {hint ? (
          <span className={cn("block text-[13px] leading-snug", hintTone === "warn" ? "font-semibold text-warning" : "text-ink-muted")}>
            {hint}
          </span>
        ) : null}
      </span>
      {trailing ?? (onClick ? <ChevronRight className="size-4 shrink-0 text-ink-faint" /> : null)}
    </>
  );
  const cls = "zw-set-row flex w-full items-center gap-3.5 px-4 py-3 text-left";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "transition-colors active:bg-surface")}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function SwitchRow({
  title,
  hint,
  checked,
  onChange,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="zw-set-row flex cursor-pointer items-center gap-3 px-4 py-3.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-medium text-ink">{title}</span>
        <span className="block text-[13px] text-ink-muted">{hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="zw-switch" data-on={checked || undefined} />
    </label>
  );
}

/**
 * Penyimpanan. Tanpa server, kehilangan data tidak bisa dipulihkan siapa pun,
 * jadi hal-hal yang biasanya tidak terlihat dibuat terlihat: apakah browser
 * berjanji tidak membuang data ini, dan apakah masih ada tindakan merusak yang
 * bisa diurungkan.
 */
function StorageGroup({ transactions, refresh, onUndo }: { transactions: number; refresh: number; onUndo: () => void }) {
  const toast = useToast();
  const [persistence, setPersistence] = useState<PersistenceState | null>(null);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [asking, setAsking] = useState(false);
  const undo = useMemo(
    () => readUndo(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sumbernya localStorage
    [transactions, refresh],
  );
  const bytes = useMemo(
    () => window.localStorage.getItem(STORAGE_KEY)?.length ?? 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- idem
    [transactions, refresh],
  );

  useEffect(() => {
    void checkPersistence().then(setPersistence);
    void estimateStorage().then(setUsage);
  }, [transactions, refresh]);

  const granted = persistence === "granted";

  return (
    <Group title={tr("Penyimpanan")} i={3}>
      <Row
        icon={ShieldCheck}
        title={granted ? tr("Penyimpanan permanen aktif") : tr("Penyimpanan belum permanen")}
        hint={
          granted
            ? tr("Browser tidak akan menghapus data ini sendiri")
            : persistence === "unsupported"
              ? tr("Browser ini tidak mendukungnya. Backup lebih sering.")
              : tr("Browser boleh menghapusnya saat memori penuh")
        }
        hintTone={granted ? undefined : "warn"}
        trailing={
          !granted && persistence !== "unsupported" ? (
            <button
              type="button"
              disabled={asking}
              onClick={async () => {
                setAsking(true);
                const result = await requestPersistence();
                setPersistence(result);
                setAsking(false);
                if (result === "granted") toast.success(tr("Penyimpanan permanen aktif"));
                else toast.error(tr("Browser belum mengabulkan. Pasang aplikasi ke layar utama, lalu coba lagi."));
              }}
              className="hz-tap shrink-0 rounded-full bg-brand px-3.5 py-1.5 text-[13px] font-semibold text-on-brand disabled:opacity-50"
            >
              {asking ? tr("Meminta…") : tr("Aktifkan")}
            </button>
          ) : null
        }
      />
      {undo ? (
        <Row
          icon={Undo2}
          title={tr("Urungkan: {v0}", { v0: tr(undo.label) })}
          hint={tr("Kembalikan keadaan dengan {v0} transaksi", { v0: undo.transactions })}
          trailing={
            <button
              type="button"
              onClick={() => {
                const ok = actions.undoLast();
                onUndo();
                if (ok) toast.success(tr("Data sebelumnya dikembalikan"));
                else toast.error(tr("Tidak ada yang bisa diurungkan."));
              }}
              className="hz-tap shrink-0 rounded-full bg-surface-2 px-3.5 py-1.5 text-[13px] font-semibold text-ink"
            >
              {tr("Urungkan")}
            </button>
          }
        />
      ) : null}
      <dl className="zw-set-row grid grid-cols-3 gap-2 px-4 py-3.5 text-[13px]">
        <div className="min-w-0">
          <dt className="text-ink-muted">{tr("Transaksi")}</dt>
          <dd className="truncate text-[15px] font-semibold tabular-nums text-ink">{transactions.toLocaleString("id-ID")}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-ink-muted">{tr("Ukuran data")}</dt>
          <dd className="truncate text-[15px] font-semibold tabular-nums text-ink">{(bytes / 1024).toFixed(1)} KB</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-ink-muted">{tr("Kuota")}</dt>
          <dd className="truncate text-[15px] font-semibold tabular-nums text-ink">
            {usage ? `${(usage.quotaBytes / 1024 / 1024 / 1024).toFixed(1)} GB` : "—"}
          </dd>
        </div>
      </dl>
    </Group>
  );
}

/**
 * Pilihan angka besar di kartu Beranda, tampil sebagai pratinjau kecil:
 * setiap pilihan memperlihatkan angkamu sendiri sebelum dipilih.
 */
function HeroMetricPicker() {
  const { state } = useStore();
  const { privacy, heroMetric } = state.settings;
  const totals = monthTotals(state.transactions, monthKey(new Date()));
  const context = {
    balance: liquidBalance(state),
    income: totals.income,
    expense: totals.expense,
    net: totals.net,
    budgetRemaining: 0,
    budgetLimit: 0,
  };
  const active = HERO_METRICS.find((m) => m.id === heroMetric) ?? HERO_METRICS[0];
  return (
    <>
      <div role="radiogroup" aria-label={tr("Angka utama di Beranda")} className="mt-2.5 grid grid-cols-2 gap-2">
        {HERO_METRICS.map((m) => {
          const on = m.id === heroMetric;
          const v = m.value(context);
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => actions.setSettings({ heroMetric: m.id })}
              className={cn("zw-metric min-w-0 rounded-2xl p-3 text-left", on && "zw-metric-on")}
            >
              <span className="block truncate text-xs font-semibold">{m.label}</span>
              <span className="mt-0.5 block truncate text-[clamp(14px,4.4vw,17px)] font-bold tabular-nums tracking-tight">
                {privacy ? "Rp ••••" : `${v < 0 ? "−" : ""}${formatIDR(Math.abs(v))}`}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[13px] text-ink-muted">{active.hint}</p>
    </>
  );
}
