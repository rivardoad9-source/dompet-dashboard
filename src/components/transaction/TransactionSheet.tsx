"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { categoriesOfType } from "@/lib/categories";
import { formatIDR, todayISO } from "@/lib/format";
import { actions } from "@/lib/store";
import type { Transaction, TxType } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { AmountInput, Field, Input, QuickAmounts } from "@/components/ui/Field";
import { ConfirmDialog } from "@/components/ui/Feedback";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useReducedMotion } from "@/lib/hooks";
import { emitTxSaved, takeFullCelebration, type TxSavedDetail } from "@/lib/motion-events";
import type { SheetOrigin } from "./TransactionSheetProvider";
import { tr } from "@/lib/i18n";

const QUICK = [10_000, 25_000, 50_000, 100_000, 250_000];

interface FormState {
  type: TxType;
  amount: number;
  categoryId: string;
  note: string;
  date: string;
}

function initialForm(editing: Transaction | null): FormState {
  if (editing) {
    const { type, amount, categoryId, note, date } = editing;
    return { type, amount, categoryId, note, date };
  }
  return { type: "out", amount: 0, categoryId: "makanan", note: "", date: todayISO() };
}

/** Quick-input bottom sheet from PRD §3A: nominal, in/out, kategori, catatan, tanggal. */
export function TransactionSheet({
  open,
  onClose,
  editing,
  origin,
}: {
  open: boolean;
  onClose: () => void;
  editing: Transaction | null;
  origin: SheetOrigin | null;
}) {
  const toast = useToast();
  const reduced = useReducedMotion();
  const [form, setForm] = useState<FormState>(() => initialForm(editing));
  const [touched, setTouched] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Tombol simpan sedang berubah jadi tanda centang. */
  const [saved, setSaved] = useState(false);

  const categories = categoriesOfType(form.type);
  const amountError = touched && form.amount <= 0 ? tr("Nominal harus lebih dari 0.") : undefined;
  const isEdit = Boolean(editing);

  function patch(next: Partial<FormState>) {
    setForm((f) => ({ ...f, ...next }));
  }

  function switchType(type: TxType) {
    // Keep a valid category when flipping between income and expense.
    const first = categoriesOfType(type)[0]?.id ?? "lainnya";
    patch({ type, categoryId: first });
  }

  function submit() {
    setTouched(true);
    if (form.amount <= 0) return;

    const payload = {
      type: form.type,
      amount: form.amount,
      categoryId: form.categoryId,
      note: form.note.trim(),
      date: form.date,
    };

    if (editing) {
      actions.updateTransaction(editing.id, payload);
      toast.success(tr("Transaksi diperbarui"));
      onClose();
      return;
    }

    /*
     * Transaksi baru. Sinyal dikirim SEBELUM data disimpan, supaya kartu saldo
     * sempat menahan angka lamanya; setelah nominal yang terbang mendarat,
     * barulah odometer berguling ke angka baru.
     *
     * Transaksi pertama dalam sesi mendapat versi penuh: tombol simpan berubah
     * jadi centang, sheet kembali masuk ke tombol catat, lalu nominal terbang
     * ke kartu saldo. Berikutnya cukup kartu saldo yang berdenyut, supaya
     * mencatat lima transaksi beruntun tetap cepat.
     */
    const commit = (full: boolean, delay = 0) => {
      const detail: TxSavedDetail = {
        amount: payload.amount,
        type: payload.type,
        origin,
        full,
        delay,
      };
      emitTxSaved(detail);
      actions.addTransaction(payload);
      // Kartu saldo tidak ada di layar (halaman lain): toast yang memberi tahu.
      if (!detail.handled) {
        toast.success(
          tr("{v0} {v1} dicatat", { v0: form.type === "in" ? tr("Pemasukan") : tr("Pengeluaran"), v1: formatIDR(form.amount) }),
        );
      }
    };

    const full = Boolean(origin) && !reduced && takeFullCelebration();
    if (!full) {
      commit(false);
      onClose();
      return;
    }
    setSaved(true);
    commit(true, 680);
    window.setTimeout(onClose, 680);
  }

  function remove() {
    if (!editing) return;
    const snapshot = editing;
    actions.deleteTransaction(snapshot.id);
    onClose();
    toast.show(tr("Transaksi dihapus"), {
      tone: "success",
      action: { label: tr("Urungkan"), onClick: () => actions.restoreTransaction(snapshot) },
    });
  }

  return (
    <>
      <Sheet
        open={open}
        origin={origin}
        onClose={saved ? () => {} : onClose}
        title={isEdit ? tr("Edit Transaksi") : tr("Catat Transaksi")}
        description={isEdit ? tr("Perbarui detail catatan ini.") : tr("Isi nominal dulu, sisanya opsional.")}
        footer={
          <div className="flex gap-3">
            {isEdit ? (
              <Button
                variant="secondary"
                size="lg"
                aria-label={tr("Hapus transaksi")}
                onClick={() => setConfirmDelete(true)}
                className="w-12 shrink-0 px-0 text-danger"
              >
                <Trash2 className="size-[18px]" />
              </Button>
            ) : null}
            <div className="flex flex-1 justify-center">
              <Button
                size="lg"
                onClick={saved ? undefined : submit}
                aria-label={saved ? tr("Tersimpan") : undefined}
                className={cn("dp-save relative w-full overflow-hidden", saved && "dp-save-ok")}
              >
                <span className="dp-save-text">{isEdit ? tr("Simpan Perubahan") : tr("Simpan Transaksi")}</span>
                <svg aria-hidden viewBox="0 0 24 24" className="dp-save-check absolute size-6" fill="none">
                  <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-5 pb-4">
          <Segmented
            name={tr("Tipe transaksi")}
            value={form.type}
            onChange={switchType}
            options={[
              { value: "out", label: tr("Pengeluaran"), colorVar: "--danger" },
              { value: "in", label: tr("Pemasukan"), colorVar: "--success" },
            ]}
          />

          <Field label={tr("Nominal")} htmlFor="tx-amount" error={amountError}>
            <AmountInput
              id="tx-amount"
              value={form.amount}
              onValueChange={(amount) => patch({ amount })}
              autoFocus={!isEdit}
            />
          </Field>

          <QuickAmounts values={QUICK} onPick={(v) => patch({ amount: form.amount + v })} />

          <Field label={tr("Kategori")}>
            <div className="grid grid-cols-4 gap-2">
              {categories.map((cat) => {
                const active = cat.id === form.categoryId;
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => patch({ categoryId: cat.id })}
                    aria-pressed={active}
                    className={cn(
                      "flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border p-2.5",
                      "transition duration-200 ease-out active:scale-95",
                      active
                        ? "border-transparent shadow-soft"
                        : "border-line bg-surface-2 hover:border-line-strong",
                    )}
                    style={
                      active
                        ? {
                            background: `color-mix(in oklab, var(${cat.colorVar}) 16%, var(--surface))`,
                            borderColor: `var(${cat.colorVar})`,
                          }
                        : undefined
                    }
                  >
                    <Icon
                      className="size-[18px]"
                      style={{ color: active ? `var(${cat.colorVar})` : "var(--ink-faint)" }}
                    />
                    <span
                      className={cn(
                        "line-clamp-2 text-center text-xs font-semibold leading-tight",
                        active ? "text-ink" : "text-ink-muted",
                      )}
                    >
                      {cat.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={tr("Tanggal")} htmlFor="tx-date">
              <Input
                id="tx-date"
                type="date"
                value={form.date}
                max={todayISO()}
                onChange={(e) => patch({ date: e.target.value })}
              />
            </Field>
            <Field label={tr("Catatan")} htmlFor="tx-note" hint={tr("Opsional")}>
              <Input
                id="tx-note"
                value={form.note}
                placeholder={tr("mis. Kopi pagi")}
                maxLength={80}
                onChange={(e) => patch({ note: e.target.value })}
              />
            </Field>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={remove}
        title={tr("Hapus transaksi ini?")}
        description={tr("Catatan akan dihapus dari riwayat. Kamu masih bisa mengurungkan sesaat setelahnya.")}
      />
    </>
  );
}
