"use client";

/**
 * Sinyal "transaksi baru tersimpan" dari sheet catat ke kartu saldo.
 *
 * Sheet tidak tahu di mana kartu saldo berada, dan kartu saldo tidak tahu dari
 * mana transaksi datang. Event di `window` menyambung keduanya tanpa membuat
 * salah satunya bergantung pada yang lain: sheet mengirim nominal dan titik
 * asal, kartu saldo (kalau sedang tampil) menerbangkan nominal itu ke angkanya
 * lalu memutar odometer. Kalau kartu saldo tidak ada di layar, event ini
 * berlalu tanpa efek apa pun.
 */
export const TX_SAVED = "dompet:tx-saved";

export interface TxSavedDetail {
  amount: number;
  type: "in" | "out";
  /** Titik layar tempat nominal mulai terbang. */
  origin: { x: number; y: number } | null;
  /** Versi penuh (terbang + gelombang) hanya untuk transaksi pertama per sesi. */
  full: boolean;
  /**
   * Jeda sebelum nominal mulai terbang (ms). Data disimpan saat event dikirim,
   * selagi tombol simpan berubah jadi centang — pekerjaan berat render ulang
   * terjadi di momen yang diam, bukan di tengah penerbangan.
   */
  delay?: number;
  /**
   * Diisi `true` oleh kartu saldo saat ia menangani event ini (sedang tampil
   * di layar). Pengirim membacanya setelah dispatch untuk memutuskan apakah
   * masih perlu toast.
   */
  handled?: boolean;
}

const FULL_KEY = "dompet.flight";

/** Benar sekali per sesi: transaksi pertama mendapat animasi lengkap. */
export function takeFullCelebration(): boolean {
  try {
    if (sessionStorage.getItem(FULL_KEY)) return false;
    sessionStorage.setItem(FULL_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function emitTxSaved(detail: TxSavedDetail) {
  window.dispatchEvent(new CustomEvent<TxSavedDetail>(TX_SAVED, { detail }));
}
