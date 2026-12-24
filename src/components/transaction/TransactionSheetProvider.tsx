"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Transaction } from "@/lib/types";
import { SaySheet } from "./SaySheet";
import { TransactionSheet } from "./TransactionSheet";

/** Titik layar tempat sheet "mekar" — biasanya pusat tombol catat. */
export interface SheetOrigin {
  x: number;
  y: number;
}

/** Isian awal untuk transaksi baru. Semua opsional: yang kosong diisi pengguna. */
export interface SheetPreset {
  type?: Transaction["type"];
  amount?: number;
  categoryId?: string;
  note?: string;
  date?: string;
  /** Tagihan yang nominalnya berubah tiap bulan: pembayaran terakhir ditawarkan, tidak diisikan. */
  lastAmount?: number;
}

interface SheetApi {
  /** Call with no argument to create, or with a transaction to edit it. */
  open: (tx?: Transaction, opts?: { origin?: SheetOrigin; preset?: SheetPreset }) => void;
  close: () => void;
  /** Catat beberapa sekaligus dari satu kalimat. */
  say: () => void;
}

interface Session {
  key: number;
  editing: Transaction | null;
  origin: SheetOrigin | null;
  preset: SheetPreset | null;
  open: boolean;
}

const Ctx = createContext<SheetApi | null>(null);

export function TransactionSheetProvider({ children }: { children: ReactNode }) {
  /*
   * Sheet tetap terpasang setelah ditutup supaya animasi keluarnya sempat
   * berjalan; `key` baru di setiap pembukaan membuat isian formulir selalu
   * mulai dari props, tanpa efek reset.
   */
  const [session, setSession] = useState<Session | null>(null);
  const [saying, setSaying] = useState<{ key: number; open: boolean } | null>(null);

  const api = useMemo<SheetApi>(
    () => ({
      open: (tx, opts) =>
        setSession({
          key: Date.now(),
          editing: tx ?? null,
          origin: opts?.origin ?? null,
          preset: opts?.preset ?? null,
          open: true,
        }),
      close: () => setSession((s) => (s ? { ...s, open: false } : s)),
      say: () => setSaying({ key: Date.now(), open: true }),
    }),
    [],
  );

  const stopSaying = useCallback(() => setSaying((s) => (s ? { ...s, open: false } : s)), []);
  const handleClose = useCallback(() => setSession((s) => (s ? { ...s, open: false } : s)), []);

  return (
    <Ctx.Provider value={api}>
      {children}
      {session ? (
        <TransactionSheet
          key={session.key}
          open={session.open}
          onClose={handleClose}
          editing={session.editing}
          origin={session.origin}
          preset={session.preset}
        />
      ) : null}
      {saying ? <SaySheet key={saying.key} open={saying.open} onClose={stopSaying} onGone={() => setSaying((s) => (s?.open ? s : null))} /> : null}
    </Ctx.Provider>
  );
}

export function useTransactionSheet(): SheetApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTransactionSheet must be used inside <TransactionSheetProvider>");
  return ctx;
}
