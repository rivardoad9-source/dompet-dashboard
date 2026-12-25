"use client";

import { setLang } from "./i18n";
import { useEffect, useSyncExternalStore } from "react";
import { DEMO_DATA_ON_FIRST_RUN } from "./config";
import { clearRescues, clearUndo, keepRescue, listRescues, readUndo, requestPersistence, saveUndo } from "./durability";
import { clampAmount } from "./format";
import { isUuid, newId } from "./ids";
import { buildSeedState, emptyState } from "./seed";
import { EMPTY_BILLS } from "./bills";
import type { AppState, Budget, BillsState, Deposit, Goal, ManualBill, Settings, ThemeName, Transaction } from "./types";
import { tr } from "./i18n";

/**
 * Satu-satunya sumber data aplikasi.
 *
 * Semuanya hidup di localStorage browser — tidak ada server, tidak ada akun,
 * tidak ada environment variable. Buka aplikasi, langsung mencatat.
 *
 * Bentuknya external store yang dibaca lewat `useSyncExternalStore`, jadi
 * setiap komponen (ring anggaran, kartu metrik, progress bar tabungan) otomatis
 * ikut ter-render ulang begitu satu transaksi masuk — tanpa state manager.
 *
 * Batas praktis localStorage sekitar 5 MB. Satu transaksi ± 150 byte, jadi
 * puluhan ribu catatan masih muat. Kalau suatu saat perlu lebih, tukar
 * `persist()` dan `hydrateStore()` ke IndexedDB — tidak ada komponen yang perlu
 * ikut berubah.
 */

export const STORAGE_KEY = "dompet.state.v1";

interface Snapshot {
  state: AppState;
  /** False saat SSR dan render klien pertama, supaya skeleton yang tampil. */
  hydrated: boolean;
  /**
   * True kalau penulisan terakhir ke localStorage gagal.
   *
   * Ini kegagalan yang paling berbahaya di aplikasi tanpa server: kuota penuh
   * atau mode privat membuat setiap simpan ditolak, sementara aplikasi tetap
   * terlihat normal karena datanya masih ada di memori. Pengguna terus
   * mencatat, lalu kehilangan semuanya begitu tab ditutup. Jadi kegagalannya
   * harus terlihat, bukan ditelan diam-diam.
   */
  saveFailed: boolean;
  /** True selama ada salinan data yang tidak terbaca dan belum diurus pengguna. */
  hasRescue: boolean;
}

const SERVER_SNAPSHOT: Snapshot = { state: emptyState(), hydrated: false, saveFailed: false, hasRescue: false };

let snapshot: Snapshot = SERVER_SNAPSHOT;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => SERVER_SNAPSHOT;

/* ==========================================================================
   Persistensi
   ========================================================================== */

/**
 * Data lama yang tidak terbaca masih di kunci aslinya dan gagal disalin.
 * Selama ini true, tidak ada yang boleh menulis ke `STORAGE_KEY`.
 */
let writesLocked = false;

function persist(state: AppState): boolean {
  if (writesLocked) return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    // Kuota penuh atau mode privat. Pemanggil yang memutuskan apa yang
    // ditampilkan — lihat `saveFailed` di Snapshot.
    return false;
  }
}

function commit(next: AppState, save = true) {
  setLang(next.settings.language);
  const saveFailed = save ? !persist(next) : snapshot.saveFailed;
  snapshot = { state: next, hydrated: true, saveFailed, hasRescue: snapshot.hasRescue };
  emit();
}

/** Setiap mutasi pengguna lewat sini, jadi tidak ada jalur yang lupa menyimpan. */
function update(fn: (state: AppState) => AppState) {
  commit(fn(snapshot.state));
}

/** Pembacaan non-reaktif, untuk event handler yang tidak perlu berlangganan. */
export function readState(): AppState {
  return snapshot.state;
}

/* ==========================================================================
   Hidrasi
   ========================================================================== */

/**
 * Gabungkan data tersimpan dengan default supaya save lama tetap terbaca.
 *
 * @throws kalau bentuknya bukan data aplikasi ini. Mengembalikan state kosong
 * di sini berarti kehilangan data yang tidak terlihat oleh siapa pun.
 */
function reconcile(raw: unknown): AppState {
  const base = emptyState();
  const parsed = raw as Partial<AppState> | null;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.transactions)) {
    throw new Error("Bentuk data tersimpan tidak dikenal");
  }

  const state: AppState = {
    transactions: parsed.transactions,
    budgets: Array.isArray(parsed.budgets) && parsed.budgets.length ? parsed.budgets : base.budgets,
    goals: Array.isArray(parsed.goals) ? parsed.goals.map((g) => (g && typeof g === "object" ? { ...g, name: typeof g.name === "string" ? g.name : "" } : g)) : base.goals,
    bills: reconcileBills(parsed.bills),
    settings: reconcileSettings(parsed.settings),
  };

  // Saring dulu: baris null akan menjatuhkan `migrateIds`, dan semuanya ikut hilang.
  return migrateIds(sanitizeAmounts(migrateTheme(state, parsed.settings?.uiVersion ?? 1)));
}

/** Foto profil hanya boleh gambar yang tertanam. Alamat internet akan membocorkan kapan aplikasi dibuka. */
const AVATAR = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const MAX_AVATAR = 300_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Pengaturan dari penyimpanan atau berkas backup, diperiksa satu per satu.
 * Yang bentuknya salah kembali ke bawaan: satu nama yang bukan teks pernah
 * cukup untuk mematikan semua halaman, termasuk Pengaturan.
 */
function reconcileSettings(raw: unknown): Settings {
  const out = { ...emptyState().settings };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  const day = (v: unknown): v is string => typeof v === "string" && ISO_DAY.test(v);
  if (typeof r.name === "string") out.name = r.name.slice(0, 60);
  if (typeof r.theme === "string") out.theme = r.theme as ThemeName;
  if (typeof r.privacy === "boolean") out.privacy = r.privacy;
  // Nilai lama "anggaran" dipindahkan oleh `migrateTheme`; yang tidak dikenal ditangani `getHeroMetric`.
  if (typeof r.heroMetric === "string") out.heroMetric = r.heroMetric as Settings["heroMetric"];
  if (typeof r.homeChart === "string") out.homeChart = r.homeChart as Settings["homeChart"];
  if (typeof r.avatar === "string" && r.avatar.length <= MAX_AVATAR && AVATAR.test(r.avatar)) out.avatar = r.avatar;
  if (typeof r.uiVersion === "number") out.uiVersion = r.uiVersion;
  if (r.language === "id" || r.language === "en") out.language = r.language;
  if (r.voice === "id" || r.voice === "en") out.voice = r.voice;
  if (typeof r.incomeGuess === "number") out.incomeGuess = clampAmount(r.incomeGuess);
  if (day(r.cashCheckedAt)) out.cashCheckedAt = r.cashCheckedAt;
  if (Array.isArray(r.noSpendDays)) out.noSpendDays = r.noSpendDays.filter(day).slice(-14);
  return out;
}

function reconcileBills(raw: unknown): BillsState {
  if (!raw || typeof raw !== "object") return { ...EMPTY_BILLS };
  const b = raw as Partial<BillsState>;
  const strings = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
  const manual = Array.isArray(b.manual)
    ? b.manual
        .filter(
        (m): m is ManualBill =>
          !!m && typeof m.key === "string" && typeof m.name === "string" && Number.isFinite(m.amount) && m.day >= 1 && m.day <= 31,
        )
        .map((m) => ({
          key: m.key,
          name: m.name,
          categoryId: typeof m.categoryId === "string" ? m.categoryId : "tagihan",
          amount: clampAmount(m.amount),
          day: Math.floor(m.day),
          ...(typeof m.from === "string" && { from: m.from }),
        }))
    : [];
  return { tracked: strings(b.tracked), dismissed: strings(b.dismissed), manual };
}

/**
 * Nama tema yang sudah tidak ada lagi, dipetakan ke penggantinya.
 *
 * `warm` (krem–terakota) dan `noir` (hitam penuh) keduanya digantikan `mono`.
 * Nama tema tersimpan di localStorage perangkat, jadi tanpa pemetaan ini
 * pengguna lama membuka aplikasi dengan nilai yang tidak dikenal siapa pun:
 * CSS-nya memang jatuh ke `:root` (yang sekarang Mono), tapi pemilih tema di
 * Pengaturan tampil kosong dan tombol putar tema mulai dari awal daftar.
 */
const RETIRED_THEMES: Record<string, ThemeName> = { warm: "langit", noir: "langit", glass: "langit" };

/**
 * Versi tampilan 2: Langit menggantikan Mono sebagai default.
 *
 * Data versi 1 yang masih memakai Mono dipindahkan ke Langit satu kali —
 * Mono adalah default lama, jadi hampir pasti tidak pernah dipilih secara
 * sadar. Midnight dibiarkan: itu pilihan aktif. Setelah `uiVersion` 2
 * tersimpan, memilih Mono lagi di Pengaturan tidak akan ditimpa.
 */
function migrateTheme(state: AppState, storedVersion: number): AppState {
  void storedVersion;
  void RETIRED_THEMES;
  // Versi 3 (ZWallet): hanya ada satu tema, Langit. Mono dan Midnight dihapus.
  if (state.settings.theme === "langit" && state.settings.uiVersion === UI_VERSION) return state;
  // Versi 4: kartu Home menampilkan total pengeluaran bulan ini (permintaan
  // pemilik). Sekali saja, dan "Sisa anggaran" yang fiturnya sudah dihapus
  // ikut dipindah. Setelah itu pilihan di Pengaturan dihormati.
  const old = state.settings.heroMetric as string;
  const heroMetric = (state.settings.uiVersion ?? 1) < 4 && (old === "saldo" || old === "anggaran") ? "keluar" : state.settings.heroMetric;
  return { ...state, settings: { ...state.settings, theme: "langit", heroMetric, uiVersion: UI_VERSION } };
}

export const UI_VERSION = 4;

/**
 * Satu baris cacat tidak boleh menjatuhkan sisanya: yang bisa dibaca dirapikan,
 * yang tidak punya nominal, tanggal, atau arah dikembalikan sebagai null.
 */
function cleanTransaction(t: Transaction | null | undefined): Transaction | null {
  if (!t || typeof t !== "object") return null;
  const amount = clampAmount(t.amount);
  if (amount <= 0 || (t.type !== "in" && t.type !== "out")) return null;
  if (typeof t.date !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t.date)) return null;
  return {
    ...t,
    amount,
    note: typeof t.note === "string" ? t.note : "",
    categoryId: typeof t.categoryId === "string" ? t.categoryId : t.type === "in" ? "lain-masuk" : "lainnya",
    createdAt: Number.isFinite(t.createdAt) ? t.createdAt : 0,
  };
}

/** Berapa baris (transaksi dan setoran) yang ada di sebuah state atau data mentah. */
function countRows(s: Partial<AppState>): number {
  const deposits = (Array.isArray(s.goals) ? s.goals : []).map((g) => (Array.isArray(g?.deposits) ? g.deposits.length : 0));
  return (s.transactions?.length ?? 0) + deposits.reduce((a, b) => a + b, 0);
}

/**
 * Membuang nominal yang tidak masuk akal dari data yang dibaca.
 *
 * Backup yang dipulihkan bisa berisi apa saja: berkas dari versi lama, hasil
 * suntingan tangan, atau — yang paling mungkin — nominal `Infinity` yang
 * ditulis versi sebelum batas nominal ada. `JSON.stringify(Infinity)`
 * menghasilkan `null`, jadi setelah sekali putaran backup nilainya kembali
 * sebagai `null` dan membuat seluruh total menjadi `NaN`. Sekali `NaN` masuk,
 * setiap angka di aplikasi ikut rusak dan tidak ada cara memulihkannya.
 *
 * Karena itu penyaringan dilakukan di sini, di pintu masuk — bukan di setiap
 * tempat yang menjumlahkan.
 */
function sanitizeAmounts(state: AppState): AppState {
  return {
    ...state,
    transactions: state.transactions.map(cleanTransaction).filter((t) => t !== null),
    goals: state.goals.filter(Boolean).map((g) => ({
      ...g,
      target: clampAmount(g.target),
      deposits: (Array.isArray(g.deposits) ? g.deposits : [])
        .filter(Boolean)
        .map((d) => ({ ...d, amount: clampAmount(d.amount) }))
        .filter((d) => d.amount > 0),
    })),
    budgets: state.budgets.filter(Boolean).map((b) => ({ ...b, limit: clampAmount(b.limit) })),
  };
}

/**
 * Versi awal template memakai id seperti `tx-abc123`. Sekarang semuanya uuid,
 * supaya id tetap unik kalau dua perangkat digabung lewat Import JSON.
 */
function migrateIds(state: AppState): AppState {
  const needsMigration =
    state.transactions.some((t) => !isUuid(t.id)) ||
    state.goals.some((g) => !isUuid(g.id) || g.deposits.some((d) => !isUuid(d.id)));

  if (!needsMigration) return state;

  return {
    ...state,
    transactions: state.transactions.map((t) => (isUuid(t.id) ? t : { ...t, id: newId() })),
    goals: state.goals.map((g) => ({
      ...g,
      id: isUuid(g.id) ? g.id : newId(),
      deposits: g.deposits.map((d) => (isUuid(d.id) ? d : { ...d, id: newId() })),
    })),
  };
}

/**
 * Membuka aplikasi dengan `?demo` memaksa dataset contoh dimuat.
 *
 * Gunanya satu: memberi tautan yang bisa dicoba calon pembeli tanpa perlu
 * memasang deployment kedua yang harus dirawat terpisah.
 *
 * Aman dipakai berdampingan dengan pengguna sungguhan, karena nilainya hanya
 * dipakai ketika penyimpanan benar-benar kosong — pengguna yang sudah punya
 * catatan tidak akan pernah tertimpa, bahkan kalau tautan itu tidak sengaja
 * mereka buka.
 */
function demoRequested(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).has("demo");
  } catch {
    return false;
  }
}

/** Amankan data mentah; kalau tidak bisa disalin, kunci aslinya dibekukan. */
function protect(raw: string) {
  if (!keepRescue(raw)) writesLocked = true;
}

/** Isi mentah yang bisa diunduh pengguna dari banner. */
export function rescueCopies(): string[] {
  const copies = listRescues().map((r) => r.raw);
  if (!writesLocked) return copies;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  return raw ? [...copies, raw] : copies;
}

let hydrationStarted = false;

export function hydrateStore() {
  if (hydrationStarted) return;
  hydrationStarted = true;

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
    // Kunjungan pertama: tampilkan dataset demo supaya template langsung hidup.
    // Bisa dimatikan lewat config untuk pemasangan ke pengguna sungguhan, dan
    // dinyalakan per-kunjungan lewat `?demo` untuk tautan pratinjau.
    const wantsDemo = DEMO_DATA_ON_FIRST_RUN || demoRequested();
    const parsed = raw ? (JSON.parse(raw) as Partial<AppState>) : null;
    const stored = raw ? reconcile(parsed) : null;
    // Ada baris yang tidak terbaca: simpan isi aslinya sebelum versi yang
    // sudah dibersihkan menimpanya.
    const lossy = Boolean(raw && parsed && stored && countRows(stored) < countRows(parsed));
    if (raw && lossy) protect(raw);

    /*
     * Dianggap kosong kalau tidak ada catatan sama sekali.
     *
     * Membuka aplikasi sekali saja sudah menulis state kosong ke penyimpanan,
     * jadi kalau syaratnya cuma "belum ada data tersimpan", tautan `?demo`
     * gagal memuat apa pun begitu pengunjung sempat membuka URL polosnya lebih
     * dulu — persis kasus yang paling sering terjadi saat tautan dibagikan.
     *
     * Anggaran bawaan sengaja tidak ikut dihitung: itu ada sejak awal dan bukan
     * hasil ketikan siapa pun. Yang dijaga adalah transaksi dan target
     * tabungan — begitu salah satunya terisi, tidak ada yang boleh menimpanya.
     */
    const blank = !stored || (!stored.transactions.length && !stored.goals.length);

    const next = wantsDemo && blank ? buildSeedState() : (stored ?? emptyState());
    // Data dari versi tampilan lama baru saja dimigrasi (tema → Langit);
    // simpan sekali supaya migrasinya tidak diulang dan pilihan berikutnya
    // dihormati. Isinya sendiri tidak berubah.
    const upgraded = Boolean(raw) && !raw!.includes(`"uiVersion":${UI_VERSION}`);
    commit(next, !raw || (wantsDemo && blank) || upgraded || lossy);
  } catch {
    // Data tersimpan rusak. Salin dulu isi aslinya: tanpa salinan, transaksi
    // pertama yang dicatat setelah ini akan menimpanya untuk selamanya.
    if (raw) protect(raw);
    commit(emptyState(), false);
  }
  if (writesLocked || listRescues().length) {
    snapshot = { ...snapshot, hasRescue: true, saveFailed: writesLocked };
    emit();
  }

  applyTheme(snapshot.state.settings.theme);
  applyLang(snapshot.state.settings.language);

  /*
   * Minta status penyimpanan permanen begitu aplikasi hidup.
   *
   * Tanpa ini penyimpanan situs berstatus "best effort" dan boleh dibuang
   * browser saat ruang perangkat menipis — mode kegagalan yang paling merusak
   * kepercayaan, karena terjadi diam-diam dan tidak bisa dipulihkan. Sengaja
   * tidak di-await: hasilnya tidak mengubah apa pun yang dirender sekarang.
   */
  void requestPersistence();
}

const THEME_COLORS: Record<string, string> = {
  langit: "#8cc4f5",
  mono: "#f5f5f4",
  midnight: "#0d1230",
};

export function applyLang(lang: Settings["language"]) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang === "id" ? "id" : "en";
}

export function applyTheme(theme: Settings["theme"]) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[theme] ?? THEME_COLORS.langit);
}

/* ==========================================================================
   Hooks
   ========================================================================== */

export function useStore(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useHydration() {
  useEffect(() => {
    hydrateStore();
  }, []);
}

/* ==========================================================================
   Actions
   ========================================================================== */

export { newId };

export const actions = {
  addTransaction(input: Omit<Transaction, "id" | "createdAt">) {
    const tx: Transaction = { ...input, id: newId(), createdAt: Date.now() };
    update((s) => ({ ...s, transactions: [...s.transactions, tx] }));
    return tx;
  },

  updateTransaction(id: string, patch: Partial<Omit<Transaction, "id">>) {
    update((s) => ({
      ...s,
      transactions: s.transactions.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  },

  deleteTransaction(id: string) {
    update((s) => ({ ...s, transactions: s.transactions.filter((t) => t.id !== id) }));
  },

  /** Membatalkan beberapa catatan yang disimpan sekaligus — satu commit. */
  deleteTransactions(ids: string[]) {
    const gone = new Set(ids);
    update((s) => ({ ...s, transactions: s.transactions.filter((t) => !gone.has(t.id)) }));
  },

  /** Penambahan massal dari importer — satu commit, bukan satu per baris. */
  addTransactions(list: Transaction[]) {
    if (!list.length) return;
    update((s) => ({ ...s, transactions: [...s.transactions, ...list] }));
  },

  /** Hari tanpa belanja: dikonfirmasi, atau dibatalkan lewat Urungkan. */
  setNoSpend(date: string, on: boolean) {
    update((s) => {
      const rest = (s.settings.noSpendDays ?? []).filter((d) => d !== date);
      // Yang ditanyakan hanya beberapa hari terakhir, jadi yang lama tidak perlu disimpan.
      return { ...s, settings: { ...s.settings, noSpendDays: on ? [...rest, date].slice(-14) : rest } };
    });
  },

  /** Mengembalikan transaksi yang baru dihapus — menyalakan tombol Urungkan. */
  restoreTransaction(tx: Transaction) {
    update((s) => ({ ...s, transactions: [...s.transactions, tx] }));
  },

  setBudget(categoryId: string, limit: number) {
    update((s) => {
      const exists = s.budgets.some((b) => b.categoryId === categoryId);
      const budgets: Budget[] = exists
        ? s.budgets.map((b) => (b.categoryId === categoryId ? { ...b, limit } : b))
        : [...s.budgets, { categoryId, limit }];
      return { ...s, budgets };
    });
  },

  removeBudget(categoryId: string) {
    update((s) => ({ ...s, budgets: s.budgets.filter((b) => b.categoryId !== categoryId) }));
  },

  addGoal(input: Omit<Goal, "id" | "deposits">) {
    const goal: Goal = { ...input, id: newId(), deposits: [] };
    update((s) => ({ ...s, goals: [...s.goals, goal] }));
    return goal;
  },

  updateGoal(id: string, patch: Partial<Omit<Goal, "id" | "deposits">>) {
    update((s) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  },

  deleteGoal(id: string) {
    update((s) => ({ ...s, goals: s.goals.filter((g) => g.id !== id) }));
  },

  addDeposit(goalId: string, input: Omit<Deposit, "id">) {
    const deposit: Deposit = { ...input, id: newId() };
    update((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId ? { ...g, deposits: [...g.deposits, deposit] } : g,
      ),
    }));
    return deposit;
  },

  deleteDeposit(goalId: string, depositId: string) {
    update((s) => ({
      ...s,
      goals: s.goals.map((g) =>
        g.id === goalId ? { ...g, deposits: g.deposits.filter((d) => d.id !== depositId) } : g,
      ),
    }));
  },

  trackBill(key: string) {
    update((s) => ({
      ...s,
      bills: {
        ...s.bills,
        tracked: [...new Set([...s.bills.tracked, key])],
        dismissed: s.bills.dismissed.filter((k) => k !== key),
      },
    }));
  },

  dismissBill(key: string) {
    update((s) => ({
      ...s,
      bills: {
        ...s.bills,
        dismissed: [...new Set([...s.bills.dismissed, key])],
        tracked: s.bills.tracked.filter((k) => k !== key),
      },
    }));
  },

  /** Membatalkan Track atau Not a bill — kembali menjadi saran. */
  undecideBill(key: string) {
    update((s) => ({
      ...s,
      bills: {
        ...s.bills,
        tracked: s.bills.tracked.filter((k) => k !== key),
        dismissed: s.bills.dismissed.filter((k) => k !== key),
      },
    }));
  },

  addManualBill(bill: ManualBill) {
    update((s) => ({
      ...s,
      bills: { ...s.bills, manual: [...s.bills.manual.filter((b) => b.key !== bill.key), bill] },
    }));
  },

  removeManualBill(key: string) {
    update((s) => ({ ...s, bills: { ...s.bills, manual: s.bills.manual.filter((b) => b.key !== key) } }));
  },

  /** Mengembalikan keadaan tagihan sebelumnya — untuk tombol Urungkan. */
  restoreBills(bills: BillsState) {
    update((s) => ({ ...s, bills }));
  },

  setSettings(patch: Partial<Settings>) {
    update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
    if (patch.theme) applyTheme(patch.theme);
    if (patch.language) applyLang(patch.language);
  },

  /*
   * Tiga tindakan di bawah menghapus catatan yang sudah ada, dan ketiganya
   * hanya berjarak satu ketukan. Masing-masing menyimpan snapshot lebih dulu
   * supaya salah tekan bisa diurungkan — lihat `undoLast`.
   */

  /**
   * Dipakai Impor dan Pulihkan dari JSON di tab Pengaturan.
   *
   * @returns false kalau snapshot urungkan gagal disimpan, sehingga tindakan
   * ini TIDAK bisa dibatalkan. Pemanggil harus mengatakannya apa adanya —
   * menjanjikan tombol Urungkan yang tidak ada adalah cara pasti kehilangan
   * kepercayaan pengguna.
   */
  replaceState(next: AppState, label = tr("Ganti seluruh data")): boolean {
    /*
     * Wajib disaring, bukan opsional.
     *
     * Isi berkas backup sepenuhnya di luar kendali kita — bisa dari versi lama,
     * hasil suntingan tangan, atau memuat `null` karena `JSON.stringify`
     * mengubah `Infinity` menjadi itu. Tanpa saringan ini satu berkas cacat
     * cukup untuk membuat seluruh angka di aplikasi menjadi `NaN`, dan justru
     * inilah jalur yang dipakai orang ketika sedang panik kehilangan data.
     */
    const safe = reconcile(next);
    const undoable = saveUndo(snapshot.state, label);
    writesLocked = false;
    commit(safe);
    applyTheme(safe.settings.theme);
    applyLang(safe.settings.language);
    return undoable;
  },

  loadDemoData(): boolean {
    const undoable = saveUndo(snapshot.state, tr("Muat ulang data demo"));
    const seeded = buildSeedState();
    commit({ ...seeded, settings: snapshot.state.settings });
    return undoable;
  },

  clearAll(): boolean {
    const undoable = saveUndo(snapshot.state, tr("Hapus semua data"));
    const cleared = emptyState();
    writesLocked = false;
    commit({ ...cleared, settings: snapshot.state.settings });
    return undoable;
  },

  /** Pengguna sudah mengunduh salinannya dan memilih membuangnya. */
  discardRescue() {
    clearRescues();
    writesLocked = false;
    snapshot = { ...snapshot, hasRescue: false };
    commit(snapshot.state);
  },

  /**
   * Mengembalikan keadaan sebelum tindakan merusak terakhir.
   *
   * Snapshot dibuang setelah dipakai, jadi tombolnya tidak berubah menjadi
   * saklar bolak-balik yang justru membingungkan.
   */
  undoLast(): boolean {
    const snap = readUndo();
    if (!snap) return false;

    commit({ ...reconcile(snap.state), settings: snapshot.state.settings });
    applyTheme(snapshot.state.settings.theme);
    applyLang(snapshot.state.settings.language);
    clearUndo();
    return true;
  },
};
