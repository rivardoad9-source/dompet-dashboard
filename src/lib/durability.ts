import type { AppState } from "./types";

/**
 * Lapisan yang menjaga data pengguna tetap ada.
 *
 * Tanpa server, satu-satunya salinan catatan keuangan pengguna hidup di
 * penyimpanan browser. Kehilangan data di aplikasi keuangan bukan gangguan
 * kecil — sekali terjadi, pengguna tidak akan mempercayai aplikasinya lagi.
 * Karena itu ada tiga pengaman berlapis di sini:
 *
 * 1. Minta status penyimpanan permanen, supaya browser tidak membuang data
 *    ini saat memori perangkat menipis.
 * 2. Simpan snapshot sebelum setiap tindakan merusak, supaya salah tekan
 *    masih bisa diurungkan.
 * 3. Catat kapan backup terakhir diambil, supaya aplikasi bisa mengingatkan
 *    sebelum terlambat.
 */

export const UNDO_KEY = "dompet.undo.v1";
export const META_KEY = "dompet.meta.v1";

/* ==========================================================================
   Penyimpanan permanen
   ========================================================================== */

export type PersistenceState = "granted" | "denied" | "unsupported";

/**
 * Meminta browser menandai penyimpanan situs ini sebagai permanen.
 *
 * Secara bawaan penyimpanan situs berstatus "best effort": saat ruang
 * perangkat menipis, browser boleh membuangnya tanpa bertanya. Status permanen
 * mengecualikan data ini dari pembersihan otomatis — hanya pengguna yang bisa
 * menghapusnya.
 *
 * Chrome memberikannya otomatis kalau aplikasi sudah dipasang ke layar utama
 * atau sering dibuka, jadi memanggilnya berulang kali tidak memunculkan
 * dialog mengganggu — kalau ditolak, ia hanya mengembalikan false.
 */
export async function requestPersistence(): Promise<PersistenceState> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return "unsupported";

  try {
    if (await navigator.storage.persisted()) return "granted";
    return (await navigator.storage.persist()) ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}

/** Status saat ini, tanpa meminta ulang. */
export async function checkPersistence(): Promise<PersistenceState> {
  if (typeof navigator === "undefined" || !navigator.storage?.persisted) return "unsupported";
  try {
    return (await navigator.storage.persisted()) ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}

export interface StorageUsage {
  usedBytes: number;
  quotaBytes: number;
}

export async function estimateStorage(): Promise<StorageUsage | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    if (usage === undefined || quota === undefined) return null;
    return { usedBytes: usage, quotaBytes: quota };
  } catch {
    return null;
  }
}

/* ==========================================================================
   Urungkan tindakan merusak
   ========================================================================== */

export interface UndoSnapshot {
  state: AppState;
  /** Tindakan yang menyebabkannya, mis. "Hapus semua data". */
  label: string;
  at: number;
  /** Jumlah transaksi sebelum tindakan itu — dipakai di teks konfirmasi. */
  transactions: number;
}

/**
 * Menyimpan keadaan sebelum tindakan merusak.
 *
 * Hanya satu tingkat, dan sengaja begitu: yang perlu diselamatkan adalah
 * "aduh, salah tekan Hapus semua" atau "impor Ganti semua padahal maksudnya
 * Tambahkan". Riwayat berlapis akan menggandakan pemakaian penyimpanan tanpa
 * menambah perlindungan yang berarti.
 */
/**
 * @returns false kalau snapshot gagal disimpan — pemanggil wajib berhenti
 * menjanjikan "bisa diurungkan" saat itu terjadi.
 */
export function saveUndo(state: AppState, label: string): boolean {
  if (typeof window === "undefined") return false;

  const snapshot: UndoSnapshot = {
    state,
    label,
    at: Date.now(),
    transactions: state.transactions.length,
  };

  try {
    /*
     * Buang snapshot lama lebih dulu.
     *
     * Snapshot berukuran sebesar seluruh data pengguna, jadi pada penyimpanan
     * yang nyaris penuh menulis yang baru sebelum melepas yang lama hampir
     * pasti ditolak — padahal ruang yang dibutuhkan sebenarnya sudah dipegang
     * oleh snapshot sebelumnya.
     */
    window.localStorage.removeItem(UNDO_KEY);
    window.localStorage.setItem(UNDO_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    // Kuota tetap penuh. Tindakan utamanya boleh jalan — menghapus data justru
    // membebaskan ruang — tapi jaring pengamannya tidak ada.
    return false;
  }
}

export function readUndo(): UndoSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UNDO_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UndoSnapshot;
    if (!parsed?.state || !Array.isArray(parsed.state.transactions)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearUndo() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(UNDO_KEY);
  } catch {
    // Tidak apa-apa; snapshot berikutnya akan menimpanya.
  }
}

/* ==========================================================================
   Salinan data yang tidak terbaca
   ========================================================================== */

export const RESCUE_KEY = "dompet.rescue.v1";

/**
 * Menyalin isi penyimpanan mentah sebelum ada yang menimpanya.
 *
 * Dipanggil saat data tersimpan rusak sebagian atau seluruhnya. Salinan lama
 * tidak pernah ditimpa: kalau sudah ada isi yang berbeda, yang baru mendapat
 * kunci sendiri.
 *
 * @returns false kalau salinannya tidak terbukti tersimpan. Pemanggil wajib
 * berhenti menulis ke kunci aslinya, karena itu satu-satunya yang tersisa.
 */
export function keepRescue(raw: string): boolean {
  try {
    if (listRescues().some((r) => r.raw === raw)) return true;
    const key = window.localStorage.getItem(RESCUE_KEY) === null ? RESCUE_KEY : `${RESCUE_KEY}.${Date.now()}`;
    window.localStorage.setItem(key, raw);
    return window.localStorage.getItem(key) === raw;
  } catch {
    return false;
  }
}

export function listRescues(): { key: string; raw: string }[] {
  const out: { key: string; raw: string }[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(RESCUE_KEY)) continue;
      const raw = window.localStorage.getItem(key);
      if (raw !== null) out.push({ key, raw });
    }
  } catch {
    // Penyimpanan diblokir: tidak ada salinan yang bisa dibaca.
  }
  return out;
}

export function clearRescues() {
  for (const { key } of listRescues()) window.localStorage.removeItem(key);
}

/* ==========================================================================
   Jejak backup
   ========================================================================== */

export interface StorageMeta {
  lastBackupAt: number | null;
  /** Jumlah transaksi saat backup terakhir diambil. */
  transactionsAtBackup: number;
}

const EMPTY_META: StorageMeta = { lastBackupAt: null, transactionsAtBackup: 0 };

export function readMeta(): StorageMeta {
  if (typeof window === "undefined") return EMPTY_META;
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return EMPTY_META;
    return { ...EMPTY_META, ...(JSON.parse(raw) as Partial<StorageMeta>) };
  } catch {
    return EMPTY_META;
  }
}

/** Dipanggil dari satu-satunya dua jalur yang menghasilkan berkas backup. */
export function markBackupTaken(transactionCount: number) {
  if (typeof window === "undefined") return;
  const meta: StorageMeta = {
    lastBackupAt: Date.now(),
    transactionsAtBackup: transactionCount,
  };
  try {
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Penanda ini hanya untuk pengingat; kegagalannya tidak merusak apa pun.
  }
}

/** Berapa transaksi yang tercatat sejak backup terakhir. */
export function unbackedCount(current: number): number {
  const meta = readMeta();
  if (meta.lastBackupAt === null) return current;
  return Math.max(0, current - meta.transactionsAtBackup);
}
