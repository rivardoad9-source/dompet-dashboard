"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Delete, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { safeToSpend } from "@/lib/bills";
import { categoriesOfType, shortLabel } from "@/lib/categories";
import { clampAmount, dateInline, formatIDR, monthLabel, shiftDay, shiftMonth, tiny, todayISO } from "@/lib/format";
import { guessCategory, habits } from "@/lib/guess";
import { useReducedMotion } from "@/lib/hooks";
import { daysInMonth } from "@/lib/horizon";
import { dateLocale, tr } from "@/lib/i18n";
import { emitTxSaved, takeFullCelebration, type TxSavedDetail } from "@/lib/motion-events";
import { liquidBalance } from "@/lib/stats";
import { actions, readState, useStore } from "@/lib/store";
import type { Transaction, TxType } from "@/lib/types";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import type { SheetOrigin, SheetPreset } from "./TransactionSheetProvider";
import { useRecorded } from "./useRecorded";

interface FormState {
  type: TxType;
  /** Digit yang diketik, tanpa pemisah. String supaya "0" di depan bisa ditolak dengan rapi. */
  digits: string;
  /** Kosong sampai dipilih. Default diam-diam membuat laporan salah tanpa ketahuan. */
  categoryId: string;
  /** False selama kategorinya masih tebakan; tebakan ditandai "?" di layar. */
  picked: boolean;
  note: string;
  date: string;
}

const MAX_DIGITS = 12;

/** Isian yang tertutup tak sengaja. Cukup di memori: hilang saat aplikasi dimuat ulang. */
let draft: FormState | null = null;

function initialForm(editing: Transaction | null, preset: SheetPreset | null): FormState {
  if (editing) {
    const { type, amount, categoryId, note, date } = editing;
    return { type, digits: String(amount), categoryId, picked: true, note, date };
  }
  if (!preset && draft) return draft;
  return {
    type: preset?.type ?? "out",
    digits: preset?.amount ? String(preset.amount) : "",
    categoryId: preset?.categoryId ?? "",
    picked: Boolean(preset?.categoryId),
    note: preset?.note ?? "",
    date: preset?.date ?? todayISO(),
  };
}

/** Kategori mengikuti catatan dan nominal selama pengguna belum memilih sendiri. */
function withGuess(form: FormState): FormState {
  if (form.picked) return form;
  const amount = clampAmount(Number(form.digits || 0));
  return { ...form, categoryId: guessCategory(readState().transactions, { type: form.type, amount, note: form.note }) ?? "" };
}

/**
 * Catat transaksi: nominal, belanja yang sering, delapan kategori, catatan,
 * lalu keypad dengan tanggal dan Simpan di dekat jempol.
 *
 * Keypad sendiri, bukan keyboard ponsel: keyboard bawaan menutupi separuh
 * layar. Di desktop angka tetap bisa diketik dari keyboard fisik, dan Enter
 * menyimpan.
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
  const recorded = useRecorded();
  const reduced = useReducedMotion();
  const { state } = useStore();
  const [form, setForm] = useState<FormState>(() => withGuess(initialForm(editing, preset)));
  const [saved, setSaved] = useState(false);
  const [picking, setPicking] = useState(false);
  const [month, setMonth] = useState(form.date.slice(0, 7));
  const [shake, setShake] = useState(0);
  const [askCategory, setAskCategory] = useState(false);
  const amountRef = useRef<HTMLElement>(null);

  const amount = clampAmount(Number(form.digits || 0));
  const categories = categoriesOfType(form.type);
  const today = todayISO();
  const again = useMemo(() => (editing ? [] : habits(readState().transactions).slice(0, 6)), [editing]);

  /* Draf dibaca sekali saat lembar dibuka, lalu dilepas. */
  useEffect(() => {
    if (!editing && !preset) draft = null;
  }, [editing, preset]);

  const patch = (next: Partial<FormState>) => setForm((f) => withGuess({ ...f, ...next }));

  function press(key: string) {
    if (saved) return;
    if (key === "back") return patch({ digits: form.digits.slice(0, -1) });
    const next = (form.digits + key).replace(/^0+/, "");
    if (next.length > MAX_DIGITS) return setShake((n) => n + 1);
    patch({ digits: next });
  }

  /** Ditutup tanpa menyimpan: isian baru disimpan sebagai draf. */
  function dismiss() {
    if (saved) return;
    onClose();
    const worth = amount > 0 || (form.note.trim() && form.note !== preset?.note);
    if (editing || preset?.lastAmount || !worth) return;
    draft = form;
    toast.show(tr("Draf disimpan"), { extra: { label: tr("Buang"), onClick: () => (draft = null) } });
  }

  function submit() {
    if (saved) return;
    if (amount <= 0) return setShake((n) => n + 1);
    if (!form.categoryId) return setAskCategory(true);
    const payload = { type: form.type, amount, categoryId: form.categoryId, note: form.note.trim(), date: form.date };

    if (editing) {
      actions.updateTransaction(editing.id, payload);
      toast.success(tr("Transaksi diperbarui"));
      onClose();
      return;
    }

    /*
     * Sinyal dikirim sebelum data disimpan, supaya grafik Beranda sempat
     * menahan angka lamanya sampai nominal yang terbang mendarat. Versi penuh
     * hanya untuk transaksi pertama dalam sesi: mencatat beruntun tetap cepat.
     */
    const full = !reduced && takeFullCelebration();
    const r = amountRef.current?.getBoundingClientRect();
    const detail: TxSavedDetail = {
      amount,
      type: payload.type,
      origin: r ? { x: r.left + r.width / 2, y: r.top } : null,
      full,
      delay: full ? 460 : 0,
    };
    emitTxSaved(detail);
    if (!full) {
      onClose();
      recorded(payload);
      return;
    }
    setSaved(true);
    recorded(payload);
    window.setTimeout(onClose, 460);
  }

  /* Keyboard fisik: angka, Backspace, Enter. Tidak aktif saat mengetik catatan. */
  const keys = useRef({ press, submit });
  useEffect(() => {
    keys.current = { press, submit };
  });
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (t?.tagName === "INPUT") {
        if (e.key === "Enter") keys.current.submit();
        return;
      }
      if (/^[0-9]$/.test(e.key)) keys.current.press(e.key);
      else if (e.key === "Backspace") keys.current.press("back");
      else if (e.key === "Enter" && t?.tagName !== "BUTTON") keys.current.submit();
      else return;
      e.preventDefault();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  /* Sisa jatah hari ini kalau belanja ini jadi disimpan. */
  const safe = useMemo(() => safeToSpend(state, liquidBalance(state), new Date(), state.settings.incomeGuess), [state]);
  let hint = "";
  let bad = false;
  if (askCategory && !form.categoryId) {
    hint = tr("Pilih kategori dulu");
    bad = true;
  } else if (preset?.lastAmount) hint = tr("Terakhir kali {v0}", { v0: formatIDR(preset.lastAmount) });
  else if (form.type === "out" && !editing) {
    if (form.date !== today) hint = tr("Masuk ke {v0}", { v0: dateInline(form.date) });
    else if (safe && !state.settings.privacy && !saved) {
      const left = safe.leftToday - amount;
      bad = left < 0;
      hint = bad
        ? tr("Lewat {v0} untuk hari ini", { v0: formatIDR(-left) })
        : amount
          ? tr("Sisa {v0} untuk hari ini", { v0: formatIDR(left) })
          : tr("{v0} aman dipakai hari ini", { v0: formatIDR(left) });
    }
  }

  const pick = (date: string) => {
    patch({ date });
    setPicking(false);
  };
  const chips = preset?.lastAmount
    ? [{ key: "last", label: tr("Sama seperti terakhir"), amount: preset.lastAmount, use: () => patch({ digits: String(preset.lastAmount) }) }]
    : form.type === "out"
      ? again.map(({ tx }) => ({
          key: tx.id,
          label: tx.note,
          amount: tx.amount,
          use: () => patch({ digits: String(tx.amount), note: tx.note, categoryId: tx.categoryId, picked: true }),
        }))
      : [];

  return (
    <Sheet open={open} origin={origin} onClose={dismiss} bare title={editing ? tr("Edit Transaksi") : tr("Catat Transaksi")}>
      <div className="pb-1">
        <div className="hz-drag -mx-1 flex items-center justify-between">
          <div role="radiogroup" aria-label={tr("Tipe transaksi")} className="hz-sw">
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
                onClick={() => {
                  if (value === form.type) return;
                  setAskCategory(false);
                  patch({ type: value, picked: false, categoryId: "" });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" onClick={dismiss} aria-label={tr("Tutup")} className="hz-ib">
            <X className="size-5" />
          </button>
        </div>

        <div key={shake} aria-live="polite" className={`hz-amt hz-drag ${shake ? "zw-shake" : ""}`}>
          <i>Rp</i>
          <b ref={amountRef} data-zero={!amount || undefined} data-in={(form.type === "in" && amount > 0) || undefined}>
            {form.type === "in" && amount ? "+" : ""}
            {amount.toLocaleString("id-ID")}
          </b>
        </div>
        <p className="hz-pv" role="status" data-bad={bad || undefined}>
          {hint}
        </p>

        {chips.length ? (
          <div className="hz-again">
            {chips.map((c) => (
              <button key={c.key} type="button" onClick={c.use}>
                {c.label}
                <span>{tiny(c.amount)}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div
          role="radiogroup"
          aria-label={tr("Kategori")}
          className="hz-cats"
          style={{ gridTemplateColumns: `repeat(${form.type === "in" ? 5 : 4}, minmax(0, 1fr))` }}
        >
          {categories.map((cat) => {
            const on = cat.id === form.categoryId;
            const guess = on && !form.picked;
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={guess ? tr("{v0}, tebakan", { v0: cat.label }) : cat.label}
                data-guess={guess || undefined}
                style={{ "--c": `var(${cat.colorVar})` } as CSSProperties}
                onClick={() => patch({ categoryId: cat.id, picked: true })}
              >
                <Icon aria-hidden className="size-[21px]" />
                {shortLabel(cat.id)}
                {guess ? "?" : ""}
              </button>
            );
          })}
        </div>

        <input
          value={form.note}
          onChange={(e) => patch({ note: e.target.value })}
          placeholder={tr("Catatan (opsional)")}
          aria-label={tr("Catatan")}
          maxLength={80}
          className="hz-in mt-2"
        />

        {picking ? (
          <Calendar month={month} selected={form.date} onMonth={setMonth} onPick={pick} />
        ) : (
          <div className="hz-keys" aria-label={tr("Papan angka")}>
            {["1", "2", "3", "back", "4", "5", "6", "date", "7", "8", "9", "save", "000", "0", "00"].map((k) => {
              if (k === "back")
                return (
                  <button key={k} type="button" className="hz-kdel" aria-label={tr("Hapus angka")} onClick={() => press("back")}>
                    <Delete aria-hidden className="size-[22px]" />
                  </button>
                );
              if (k === "date")
                return (
                  <button
                    key={k}
                    type="button"
                    className="hz-kdate"
                    aria-label={tr("Tanggal: {v0}. Ketuk untuk mengganti", { v0: dateInline(form.date) })}
                    onClick={() => {
                      setMonth(form.date.slice(0, 7));
                      setPicking(true);
                    }}
                  >
                    <CalendarDays aria-hidden className="size-[18px]" />
                    {form.date === today
                      ? tr("Hari ini")
                      : new Date(`${form.date}T00:00:00`).toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })}
                  </button>
                );
              if (k === "save")
                return (
                  <button
                    key={k}
                    type="button"
                    className="hz-save"
                    data-off={!amount || undefined}
                    data-ok={saved || undefined}
                    aria-label={saved ? tr("Tersimpan") : tr("Simpan")}
                    onClick={submit}
                  >
                    {saved ? (
                      <svg aria-hidden viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    ) : (
                      tr("Simpan")
                    )}
                  </button>
                );
              return (
                <button key={k} type="button" onClick={() => press(k)}>
                  {k}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Kalender sebulan. Menggantikan keypad di tempat yang sama, jadi lembarnya tidak berubah tinggi. */
function Calendar({
  month,
  selected,
  onMonth,
  onPick,
}: {
  month: string;
  selected: string;
  onMonth: (key: string) => void;
  onPick: (iso: string) => void;
}) {
  const today = todayISO();
  const [y, m] = month.split("-").map(Number);
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  return (
    <div className="hz-cal">
      <div className="hz-calh">
        <span className="flex-1 pl-2">{monthLabel(month, true)}</span>
        <button type="button" className="q" onClick={() => onPick(today)}>
          {tr("Hari ini")}
        </button>
        <button type="button" className="q" onClick={() => onPick(shiftDay(today, -1))}>
          {tr("Kemarin")}
        </button>
        <button type="button" className="grid size-9 place-items-center" aria-label={tr("Bulan sebelumnya")} onClick={() => onMonth(shiftMonth(month, -1))}>
          <ChevronLeft className="size-[18px]" />
        </button>
        <button
          type="button"
          className="grid size-9 place-items-center disabled:opacity-30"
          disabled={month >= today.slice(0, 7)}
          aria-label={tr("Bulan berikutnya")}
          onClick={() => onMonth(shiftMonth(month, 1))}
        >
          <ChevronRight className="size-[18px]" />
        </button>
      </div>
      <div className="hz-calg">
        {Array.from({ length: offset }, (_, i) => (
          <i key={`e${i}`} />
        ))}
        {Array.from({ length: daysInMonth(month) }, (_, i) => {
          const iso = `${month}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button key={iso} type="button" disabled={iso > today} aria-pressed={iso === selected} aria-label={dateInline(iso)} onClick={() => onPick(iso)}>
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

