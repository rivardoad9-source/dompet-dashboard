"use client";

import { CalendarDays, Delete, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { categoriesOfType } from "@/lib/categories";
import { clampAmount, formatDateHuman, formatIDR, todayISO, toISO } from "@/lib/format";
import { categoryFromNote } from "@/lib/guess";
import { actions, readState } from "@/lib/store";
import type { Transaction, TxType } from "@/lib/types";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useReducedMotion } from "@/lib/hooks";
import { emitTxSaved, takeFullCelebration, type TxSavedDetail } from "@/lib/motion-events";
import type { SheetOrigin, SheetPreset } from "./TransactionSheetProvider";
import { tr } from "@/lib/i18n";

interface FormState {
  type: TxType;
  /** Digit yang diketik, tanpa pemisah. String supaya "0" di depan bisa ditolak dengan rapi. */
  digits: string;
  /** Kosong sampai dipilih. Default diam-diam membuat laporan salah tanpa ketahuan. */
  categoryId: string;
  /** True setelah pengguna memilih sendiri, supaya catatan tidak menggantinya lagi. */
  picked: boolean;
  note: string;
  date: string;
}

const MAX_DIGITS = 12;

function initialForm(editing: Transaction | null, preset: SheetPreset | null): FormState {
  if (editing) {
    const { type, amount, categoryId, note, date } = editing;
    return { type, digits: String(amount), categoryId, picked: true, note, date };
  }
  return {
    type: preset?.type ?? "out",
    digits: preset?.amount ? String(preset.amount) : "",
    categoryId: preset?.categoryId ?? "",
    picked: Boolean(preset?.categoryId),
    note: preset?.note ?? "",
    date: todayISO(),
  };
}

function yesterdayISO() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toISO(d);
}

function dateLabel(iso: string) {
  if (iso === todayISO()) return tr("Hari ini");
  if (iso === yesterdayISO()) return tr("Kemarin");
  return formatDateHuman(iso);
}

/**
 * Catat transaksi: nominal besar dengan keypad sendiri, kategori dalam satu
 * baris geser, catatan dan tanggal satu baris, lalu Simpan.
 *
 * Keypad sendiri, bukan keyboard ponsel: keyboard bawaan menutupi separuh
 * layar dan menyembunyikan kategori. Di desktop angka tetap bisa diketik
 * langsung dari keyboard fisik, dan Enter menyimpan.
 */
export function TransactionSheet({
  open,
  onClose,
  editing,
  origin,
  preset,
}: {
  open: boolean;
  onClose: () => void;
  editing: Transaction | null;
  origin: SheetOrigin | null;
  preset: SheetPreset | null;
}) {
  const toast = useToast();
  const reduced = useReducedMotion();
  const [form, setForm] = useState<FormState>(() => initialForm(editing, preset));
  const [saved, setSaved] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [shake, setShake] = useState(0);
  const [askCategory, setAskCategory] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);
  const catsRef = useRef<HTMLDivElement>(null);

  const amount = clampAmount(Number(form.digits || 0));
  const categories = categoriesOfType(form.type);
  const isEdit = Boolean(editing);

  function patch(next: Partial<FormState>) {
    setForm((f) => ({ ...f, ...next }));
  }

  function press(key: string) {
    setForm((f) => {
      if (key === "back") return { ...f, digits: f.digits.slice(0, -1) };
      const next = (f.digits + key).replace(/^0+/, "");
      if (next.length > MAX_DIGITS) {
        setShake((n) => n + 1);
        return f;
      }
      return { ...f, digits: next };
    });
  }

  function switchType(type: TxType) {
    if (type === form.type) return;
    patch({ type, picked: false, categoryId: categoryFromNote(readState().transactions, type, form.note) ?? "" });
    setAskCategory(false);
  }

  function changeNote(note: string) {
    if (form.picked) return patch({ note });
    patch({ note, categoryId: categoryFromNote(readState().transactions, form.type, note) ?? "" });
  }

  function submit() {
    if (amount <= 0 || saved) {
      setShake((n) => n + 1);
      return;
    }
    if (!form.categoryId) {
      setAskCategory(true);
      if (catsRef.current) catsRef.current.scrollLeft = 0;
      return;
    }
    const payload = {
      type: form.type,
      amount,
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
     * Sinyal dikirim sebelum data disimpan, supaya kartu saldo sempat menahan
     * angka lamanya; setelah nominal yang terbang mendarat, barulah odometer
     * berguling ke angka baru. Versi penuh hanya untuk transaksi pertama
     * dalam sesi, supaya mencatat lima transaksi beruntun tetap cepat.
     */
    const commit = (full: boolean, delay = 0) => {
      const detail: TxSavedDetail = { amount, type: payload.type, origin, full, delay };
      emitTxSaved(detail);
      actions.addTransaction(payload);
      if (!detail.handled) {
        toast.success(
          tr("{v0} {v1} dicatat", {
            v0: form.type === "in" ? tr("Pemasukan") : tr("Pengeluaran"),
            v1: formatIDR(amount),
          }),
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

  /* Keyboard fisik: angka, Backspace, Enter. Tidak aktif saat mengetik catatan. */
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        press(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        press("back");
      } else if (e.key === "Enter") {
        e.preventDefault();
        submitRef.current();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  /* Kategori terpilih selalu terlihat, termasuk saat sheet dibuka dari "Catat pembayaran". */
  useEffect(() => {
    const box = catsRef.current;
    const el = box?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!box || !el) return;
    box.scrollLeft = Math.max(0, el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2);
  }, [form.categoryId, form.type, open]);

  function openNativePicker() {
    const el = dateInput.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  }

  const today = todayISO();
  const yesterday = yesterdayISO();
  const otherDate = form.date !== today && form.date !== yesterday;

  return (
    <Sheet
      open={open}
      origin={origin}
      onClose={saved ? () => {} : onClose}
      bare
      title={isEdit ? tr("Edit Transaksi") : tr("Catat Transaksi")}
      footer={
        <button
          type="button"
          onClick={submit}
          aria-disabled={amount <= 0 || undefined}
          aria-label={saved ? tr("Tersimpan") : undefined}
          className={cn(
            "dp-save relative mx-auto grid h-[54px] w-full place-items-center rounded-[18px] bg-brand text-base font-semibold text-on-brand",
            amount <= 0 && "opacity-40",
            saved && "dp-save-ok",
          )}
        >
          <span className="dp-save-text">{isEdit ? tr("Simpan Perubahan") : tr("Simpan")}</span>
          <svg aria-hidden viewBox="0 0 24 24" className="dp-save-check absolute size-6" fill="none">
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      }
    >
      <div className="pb-1 pt-1">
        <div className="flex items-center justify-between gap-3">
          <div role="radiogroup" aria-label={tr("Tipe transaksi")} className="flex w-[210px] rounded-[14px] bg-surface-2 p-[3px]">
            {(
              [
                ["out", tr("Uang keluar")],
                ["in", tr("Uang masuk")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.type === value}
                onClick={() => switchType(value)}
                className={cn(
                  "h-9 flex-1 rounded-[11px] text-[13px] font-semibold transition-colors duration-200",
                  form.type === value ? "bg-surface text-ink shadow-soft" : "text-ink-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr("Tutup")}
            className="grid size-9 place-items-center rounded-full bg-surface-2 text-ink-muted transition active:scale-90"
          >
            <X className="size-[18px]" />
          </button>
        </div>

        {/* Nominal */}
        <div
          key={shake}
          aria-live="polite"
          className={cn(
            "mt-4 flex h-[62px] items-baseline justify-center gap-1.5 whitespace-nowrap tabular-nums",
            shake > 0 && "zw-shake",
          )}
        >
          <span className="text-xl font-semibold text-ink-faint">Rp</span>
          <span
            className={cn(
              "text-[44px] font-bold leading-none tracking-tight",
              !amount ? "text-ink-faint/60" : form.type === "in" ? "text-success" : "text-ink",
            )}
          >
            {form.type === "in" && amount ? "+" : ""}
            {amount.toLocaleString("id-ID")}
          </span>
          <span aria-hidden className="zw-caret ml-0.5 h-9 w-0.5 self-center rounded bg-brand" />
        </div>

        {/* Kategori */}
        <div ref={catsRef} className="dp-no-scrollbar relative -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 py-0.5" role="radiogroup" aria-label={tr("Kategori")}>
          {categories.map((cat) => {
            const active = cat.id === form.categoryId;
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => patch({ categoryId: cat.id, picked: true })}
                className={cn(
                  "flex h-10 shrink-0 items-center gap-2 rounded-full border pl-1.5 pr-3.5 text-[13px] font-semibold transition-colors duration-200",
                  active
                    ? form.type === "in"
                      ? "border-success bg-success text-white"
                      : "border-brand bg-brand text-on-brand"
                    : "border-line bg-surface-2 text-ink-muted",
                )}
              >
                <span
                  className={cn("grid size-7 place-items-center rounded-full", active ? "bg-white/20" : "bg-surface")}
                  style={active ? undefined : { color: `var(${cat.colorVar})` }}
                >
                  <Icon className="size-4" />
                </span>
                {cat.label}
              </button>
            );
          })}
        </div>

        {askCategory && !form.categoryId ? (
          <p role="alert" className="mt-1.5 text-[13px] font-semibold text-danger">
            {tr("Pilih kategori dulu")}
          </p>
        ) : null}

        {/* Catatan + tanggal */}
        <div className="mt-2.5 flex gap-2">
          <input
            value={form.note}
            onChange={(e) => changeNote(e.target.value)}
            placeholder={tr("Catatan (opsional)")}
            aria-label={tr("Catatan")}
            maxLength={80}
            className="h-11 min-w-0 flex-1 rounded-[14px] border border-line bg-surface-2 px-3.5 text-base text-ink placeholder:text-ink-faint focus:border-brand focus:bg-surface focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setPickingDate((v) => !v)}
            aria-expanded={pickingDate}
            aria-label={tr("Tanggal: {v0}. Ketuk untuk mengganti", { v0: dateLabel(form.date) })}
            className={cn(
              "flex h-11 shrink-0 items-center gap-1.5 rounded-[14px] border px-3 text-[13px] font-semibold transition-colors",
              pickingDate || otherDate ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface-2 text-ink-muted",
            )}
          >
            <CalendarDays className="size-4" />
            {dateLabel(form.date)}
          </button>
        </div>

        {pickingDate ? (
          <div className="zw-pop mt-2 flex gap-2">
            {[
              [today, tr("Hari ini")],
              [yesterday, tr("Kemarin")],
            ].map(([iso, label]) => (
              <button
                key={iso}
                type="button"
                onClick={() => {
                  patch({ date: iso });
                  setPickingDate(false);
                }}
                aria-pressed={form.date === iso}
                className={cn(
                  "h-10 flex-1 rounded-full border text-[13px] font-semibold",
                  form.date === iso ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-muted",
                )}
              >
                {label}
              </button>
            ))}
            <label
              className={cn(
                "relative flex h-10 flex-[1.4] cursor-pointer items-center justify-center gap-1.5 rounded-full border text-[13px] font-semibold",
                otherDate ? "border-ink bg-ink text-surface" : "border-line bg-surface text-ink-muted",
              )}
              onClick={(e) => {
                e.preventDefault();
                openNativePicker();
              }}
            >
              <CalendarDays className="size-4" />
              {otherDate ? formatDateHuman(form.date) : tr("Pilih tanggal")}
              <input
                ref={dateInput}
                type="date"
                value={form.date}
                max={today}
                aria-label={tr("Pilih tanggal")}
                onChange={(e) => {
                  if (!e.target.value) return;
                  patch({ date: e.target.value });
                  setPickingDate(false);
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </div>
        ) : null}

        {/* Keypad */}
        <div className="mt-3 grid grid-cols-3 gap-1.5" aria-label={tr("Papan angka")}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "back"].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => (k === "000" ? ["0", "0", "0"].forEach(press) : press(k))}
              aria-label={k === "back" ? tr("Hapus angka") : k}
              className="grid h-[50px] place-items-center rounded-2xl bg-surface-2 text-[22px] font-medium text-ink transition duration-100 active:scale-95 active:bg-brand-soft"
            >
              {k === "back" ? <Delete className="size-[22px]" /> : k}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
