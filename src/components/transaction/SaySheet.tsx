"use client";

import { Check, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Lumi, Splash } from "@/components/lumi/Lumi";
import { useToast } from "@/components/ui/Toast";
import { categoriesOfType, getCategory, shortLabel } from "@/lib/categories";
import { clampAmount, dateInline, formatIDR, formatNumberInput, parseNumberInput, shiftDay, todayISO } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks";
import { tr } from "@/lib/i18n";
import { newId } from "@/lib/ids";
import { useBackToClose } from "@/lib/layers";
import { emitTxSaved, takeFullCelebration } from "@/lib/motion-events";
import { amountSpans, categoryFor, parseSaid } from "@/lib/say";
import { actions, readState } from "@/lib/store";
import type { Transaction, TxType } from "@/lib/types";
import { useRecorded } from "./useRecorded";

interface Row {
  id: string;
  type: TxType;
  /** Teks berpemisah ribuan, persis yang terlihat di kolomnya. */
  amount: string;
  note: string;
  date: string;
  categoryId: string;
  /** False selama kategorinya masih tebakan. */
  picked: boolean;
}

const MAX_TEXT = 600;
const CATCH_MS = 760;
const FOCUSABLE = "button:not([disabled]), input, textarea";

/** Kalimat yang ditutup tak sengaja. Cukup di memori. */
let draft = "";

const valueOf = (r: Row) => clampAmount(parseNumberInput(r.amount));

/** Kalimat dengan nominalnya disorot. */
function Marked({ text }: { text: string }) {
  const parts = [];
  let at = 0;
  for (const s of amountSpans(text)) {
    parts.push(text.slice(at, s.start), <mark key={s.start}>{text.slice(s.start, s.end)}</mark>);
    at = s.end;
  }
  return (
    <>
      {parts}
      {text.slice(at)}
    </>
  );
}

/**
 * Catat beberapa sekaligus dari satu kalimat: tulis, Lumi memilah, periksa,
 * simpan. Pembacaannya di perangkat (`lib/say.ts`), dan tidak ada yang
 * tersimpan sebelum tombol simpan ditekan.
 */
export function SaySheet({ open, onClose, onGone }: { open: boolean; onClose: () => void; onGone: () => void }) {
  const toast = useToast();
  const recorded = useRecorded();
  const reduced = useReducedMotion();
  const [text, setText] = useState(() => draft);
  const [step, setStep] = useState<"write" | "catch" | "check">("write");
  const [rows, setRows] = useState<Row[]>([]);
  const [fixing, setFixing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const done = useRef(false);

  const said = step === "write" ? parseSaid(text, todayISO(), readState().transactions) : [];

  const close = useCallback(() => {
    if (!done.current) draft = text.trim() ? text : "";
    onClose();
  }, [onClose, text]);
  useBackToClose(open, close);

  /* Ikut bagian layar yang tidak tertutup keyboard. */
  useLayoutEffect(() => {
    const view = window.visualViewport;
    const fit = () => {
      if (!frame.current || !view) return;
      frame.current.style.height = `${view.height}px`;
      frame.current.style.transform = `translateY(${view.offsetTop}px)`;
      frame.current.toggleAttribute("data-tight", view.height < 520);
    };
    fit();
    view?.addEventListener("resize", fit);
    view?.addEventListener("scroll", fit);
    return () => {
      view?.removeEventListener("resize", fit);
      view?.removeEventListener("scroll", fit);
    };
  }, []);

  /* Masuk, fokus, dan kunci gulir. Fokus di layout effect supaya masih dalam ketukan pengguna (iOS). */
  useLayoutEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(draft.length, draft.length);
    root.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, [open]);

  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (open) return;
    root.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" });
    const t = window.setTimeout(() => gone.current(), 210);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (step !== "catch") return;
    const t = window.setTimeout(() => setStep("check"), reduced ? 0 : CATCH_MS);
    return () => window.clearTimeout(t);
  }, [step, reduced]);
  const cameFrom = useRef(step);
  useLayoutEffect(() => {
    if (step === "check") heading.current?.focus({ preventScroll: true });
    if (step === "write" && cameFrom.current !== "write") field.current?.focus({ preventScroll: true });
    cameFrom.current = step;
  }, [step]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    }
    if (e.key !== "Tab" || !root.current) return;
    const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    const edge = e.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === heading.current)) return;
    e.preventDefault();
    (e.shiftKey ? items.at(-1) : items[0])?.focus();
  }

  function read() {
    if (step !== "write") return;
    if (!said.length) {
      setProblem(tr("Perlu minimal satu nominal, misalnya “kopi 18 ribu”."));
      field.current?.focus();
      return;
    }
    setRows(said.map((s) => ({ id: newId(), type: s.type, amount: s.amount.toLocaleString("id-ID"), note: s.note, date: s.date, categoryId: s.categoryId, picked: false })));
    setProblem("");
    setFixing(null);
    setStep("catch");
  }

  function patch(id: string, next: Partial<Row>) {
    setProblem("");
    setRows((list) =>
      list.map((r) => {
        if (r.id !== id) return r;
        const n = { ...r, ...next };
        return n.picked ? n : { ...n, categoryId: categoryFor(n.type, n.note, valueOf(n), readState().transactions) };
      }),
    );
  }

  function remove(id: string) {
    const left = rows.filter((r) => r.id !== id);
    setProblem("");
    if (fixing === id) setFixing(null);
    if (left.length) {
      setRows(left);
      heading.current?.focus({ preventScroll: true });
    } else {
      done.current = true;
      draft = "";
      onClose();
    }
  }

  function save() {
    if (done.current || step !== "check") return;
    if (rows.some((r) => !valueOf(r))) return setProblem(tr("Isi nominalnya dulu"));
    const blank = rows.find((r) => !r.categoryId);
    if (blank) {
      setFixing(blank.id);
      return setProblem(tr("Pilih kategori dulu"));
    }
    done.current = true;
    draft = "";
    const inputs = rows.map((r) => ({ type: r.type, amount: valueOf(r), categoryId: r.categoryId, note: r.note.trim(), date: r.date }));
    const net = inputs.reduce((n, r) => n + (r.type === "in" ? r.amount : -r.amount), 0);
    // Sinyal dikirim sebelum data disimpan, supaya grafik Beranda sempat menahan angka lamanya.
    emitTxSaved({ amount: Math.abs(net), type: net > 0 ? "in" : "out", origin: { x: window.innerWidth / 2, y: window.innerHeight / 2 }, full: !reduced && takeFullCelebration(), delay: 160 });
    if (inputs.length === 1) recorded(inputs[0]);
    else {
      const now = Date.now();
      const list: Transaction[] = inputs.map((r, i) => ({ ...r, id: newId(), createdAt: now + i }));
      actions.addTransactions(list);
      toast.show(tr("{v0} catatan disimpan", { v0: list.length }), {
        action: { label: tr("Urungkan"), onClick: () => actions.deleteTransactions(list.map((t) => t.id)) },
      });
    }
    onClose();
  }

  const out = rows.reduce((n, r) => n + (r.type === "out" ? valueOf(r) : 0), 0);
  const income = rows.reduce((n, r) => n + (r.type === "in" ? valueOf(r) : 0), 0);
  const today = todayISO();

  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label={tr("Catat dengan kalimat")}
      className="lm-over"
      data-closing={!open || undefined}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (step === "write" && (e.target === e.currentTarget || e.target === frame.current)) close();
      }}
    >
      <div ref={frame} className="lm-frame">
        {step === "write" ? (
          <>
            <div className="lm-bubble">
              <textarea
                ref={field}
                value={text}
                maxLength={MAX_TEXT}
                enterKeyHint="done"
                autoComplete="off"
                aria-label={tr("Apa saja yang kamu belanjakan?")}
                placeholder={tr("Nasi padang 25 ribu, gojek 14rb, kopi 18k")}
                onChange={(e) => {
                  setProblem("");
                  setText(e.target.value);
                }}
                onKeyDown={(e) => {
                  // Enter milik keyboard yang sedang menyusun kata (IME) bukan perintah.
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  read();
                }}
              />
              <p className="lm-heard" role="status" data-bad={problem ? "" : undefined}>
                {problem ||
                  (said.length
                    ? said.map((s, i) => (
                        <span key={i}>
                          {s.note || getCategory(s.categoryId || (s.type === "in" ? "lain-masuk" : "lainnya")).label}{" "}
                          <mark>
                            {s.type === "in" ? "+" : ""}
                            {s.amount.toLocaleString("id-ID")}
                          </mark>{" "}
                        </span>
                      ))
                    : tr("Tulis seperti kamu mengucapkannya. Mikrofon di keyboard juga bisa."))}
              </p>
            </div>
            <div className="lm-row">
              <button type="button" className="lm-side" aria-label={tr("Tutup")} onClick={close}>
                <X aria-hidden className="size-[22px]" />
              </button>
              <div className="lm-stack">
                <Lumi mood={problem ? "wow" : said.length ? "happy" : "idle"} size={118} fins rise />
                <Splash width={126} />
              </div>
              <button type="button" className="lm-go" aria-label={tr("Baca kalimatnya")} data-off={said.length ? undefined : ""} onClick={read}>
                <Check aria-hidden className="size-7" strokeWidth={3} />
              </button>
            </div>
          </>
        ) : step === "catch" ? (
          <>
            <div className="lm-bubble lm-said">
              <Marked text={text} />
            </div>
            <div className="lm-stack">
              <Lumi mood="think" size={136} fins rise />
              {[0, 1, 2].map((i) => (
                <i key={i} aria-hidden className="lm-coin" style={{ "--at": `${i * -0.4}s` } as CSSProperties} />
              ))}
              <Splash width={146} />
            </div>
            <p className="lm-note" role="status">
              {tr("Menangkap semuanya…")}
            </p>
          </>
        ) : (
          <>
            <div className="lm-peek">
              <Lumi mood="happy" size={136} rise />
            </div>
            <div className="lm-ticket">
              <h2 ref={heading} tabIndex={-1}>
                {rows.length > 1 ? tr("Dapat semuanya, {v0}!", { v0: rows.length }) : tr("Dapat!")}
              </h2>
              <p className="lm-hint" role="status" data-bad={problem ? "" : undefined}>
                {problem || tr("Ketuk untuk memperbaiki")}
              </p>
              <ul>
                {rows.map((r, i) => {
                  const cat = r.categoryId ? getCategory(r.categoryId) : null;
                  const Icon = cat?.icon;
                  const n = i + 1;
                  const name = r.note.trim() || tr("Tanpa nama");
                  const label = cat ? shortLabel(cat.id) : tr("Pilih kategori");
                  return (
                    <li key={r.id} style={{ "--i": Math.min(i, 8), "--c": cat ? `var(${cat.colorVar})` : "var(--warning)" } as CSSProperties}>
                      <div className="lm-item">
                        <button
                          type="button"
                          className="lm-cat"
                          data-empty={cat ? undefined : ""}
                          aria-expanded={fixing === r.id}
                          aria-label={tr("Kategori {v0}: {v1}. Ketuk untuk mengganti", { v0: name, v1: label })}
                          onClick={() => setFixing(fixing === r.id ? null : r.id)}
                        >
                          {Icon ? <Icon aria-hidden className="size-[21px]" /> : "?"}
                        </button>
                        <label className="lm-name">
                          <input value={r.note} maxLength={80} placeholder={tr("Tanpa nama")} aria-label={tr("Nama catatan {v0}", { v0: n })} onChange={(e) => patch(r.id, { note: e.target.value })} />
                          <small>
                            {label}, {dateInline(r.date)}
                          </small>
                        </label>
                        <input
                          className="lm-amount"
                          inputMode="numeric"
                          value={r.amount}
                          placeholder="0"
                          data-in={r.type === "in" ? "" : undefined}
                          aria-label={tr("Nominal catatan {v0}", { v0: n })}
                          onChange={(e) => patch(r.id, { amount: formatNumberInput(e.target.value.replace(/\D/g, "").slice(0, 12)) })}
                        />
                        <button type="button" className="lm-drop" aria-label={tr("Buang catatan {v0}", { v0: name })} onClick={() => remove(r.id)}>
                          <X aria-hidden className="size-[17px]" />
                        </button>
                      </div>
                      {fixing === r.id ? (
                        <div className="lm-fix">
                          <div className="lm-chips">
                            {(
                              [
                                ["out", tr("Uang keluar")],
                                ["in", tr("Uang masuk")],
                              ] as const
                            ).map(([type, text2]) => (
                              <button key={type} type="button" aria-pressed={r.type === type} onClick={() => r.type !== type && patch(r.id, { type, picked: false })}>
                                {text2}
                              </button>
                            ))}
                            <span aria-hidden />
                            {[today, shiftDay(today, -1)].map((d) => (
                              <button key={d} type="button" aria-pressed={r.date === d} onClick={() => patch(r.id, { date: d })}>
                                {d === today ? tr("Hari ini") : tr("Kemarin")}
                              </button>
                            ))}
                          </div>
                          <div role="radiogroup" aria-label={tr("Kategori")} className="hz-cats" style={{ gridTemplateColumns: `repeat(${r.type === "in" ? 5 : 4}, minmax(0, 1fr))` }}>
                            {categoriesOfType(r.type).map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                role="radio"
                                aria-checked={c.id === r.categoryId}
                                aria-label={c.label}
                                style={{ "--c": `var(${c.colorVar})` } as CSSProperties}
                                onClick={() => {
                                  patch(r.id, { categoryId: c.id, picked: true });
                                  setFixing(null);
                                }}
                              >
                                <c.icon aria-hidden className="size-[21px]" />
                                {shortLabel(c.id)}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <div className="lm-total">
                <span>{income && out ? tr("Selisih") : "Total"}</span>
                <span>
                  {income > out ? "+" : income && out ? "−" : ""}
                  {formatIDR(Math.abs(income - out))}
                </span>
              </div>
              <button type="button" className="lm-back" onClick={() => setStep("write")}>
                {tr("Ubah kalimat")}
              </button>
            </div>
            <div className="lm-foot">
              <button type="button" onClick={close}>
                {tr("Batal")}
              </button>
              <button type="button" className="lm-save" onClick={save}>
                {rows.length > 1 ? tr("Simpan semua ({v0})", { v0: rows.length }) : tr("Simpan")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
