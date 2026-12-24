"use client";

import { Camera, Check, Images, Mic, RotateCcw, Trash2, X } from "lucide-react";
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
import { kindOfShop } from "@/lib/receipt";
import { scanReceipt, ScanError, stopScanner, type Scan, type ScanProblem } from "@/lib/receipt-scan";
import { amountSpans, categoryFor, parseSaid, type Said } from "@/lib/say";
import { actions, readState, useStore } from "@/lib/store";
import type { Settings, Transaction, TxType } from "@/lib/types";
import { listen, voiceSupported, type VoiceLang, type VoiceProblem, type VoiceSession } from "@/lib/voice";
import { useTransactionSheet } from "./TransactionSheetProvider";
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

const rowOf = (s: Said): Row => ({
  id: newId(),
  type: s.type,
  amount: s.amount.toLocaleString("id-ID"),
  note: s.note,
  date: s.date,
  categoryId: s.categoryId,
  picked: false,
});

const MAX_TEXT = 600;
const CATCH_MS = 760;
const FOCUSABLE = "button:not([disabled]), input, textarea";

/** Kalimat yang dikembalikan lewat Urungkan setelah layar ditutup. */
let draft = "";

/** Bahasa bicara tidak selalu sama dengan bahasa aplikasi: banyak yang memakai tampilan Inggris tapi mencatat dalam Indonesia. */
function spokenLanguage(settings: Settings): VoiceLang {
  if (settings.voice) return settings.voice;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  const local = /^Asia\/(Jakarta|Pontianak|Makassar|Jayapura)$/.test(zone) || navigator.languages?.some((l) => /^id\b/i.test(l));
  return settings.language === "id" || local ? "id" : "en";
}

function voiceMessage(problem: VoiceProblem): string {
  if (problem === "denied") return tr("Mikrofon belum diizinkan. Nyalakan di pengaturan browser untuk situs ini.");
  if (problem === "offline") return tr("Suara butuh internet. Tulis dulu saja, mencatatnya tetap jalan.");
  if (problem === "silent") return tr("Belum terdengar apa-apa. Coba lagi, agak dekat ke ponsel.");
  return tr("Browser ini tidak mendukung suara. Buka ZWallet di Chrome atau Safari, atau pakai mikrofon di keyboard.");
}

function scanMessage(problem: ScanProblem): string {
  if (problem === "photo") return tr("Foto ini tidak bisa dibuka. Coba foto lain.");
  if (problem === "engine") return tr("Pembaca struk belum terunduh. Sambungkan internet sebentar, lalu coba lagi.");
  return tr("Struknya belum terbaca. Foto lebih dekat, rata, dan terang.");
}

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
  const sheet = useTransactionSheet();
  const reduced = useReducedMotion();
  const [text, setText] = useState(() => draft);
  /** Isi kalimat sebelum ucapan terakhir atau sebelum dihapus. */
  const [previous, setPrevious] = useState<string | null>(null);
  const [step, setStep] = useState<"write" | "catch" | "scan" | "check">("write");
  const [rows, setRows] = useState<Row[]>([]);
  const [fixing, setFixing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const { state } = useStore();
  const lang = spokenLanguage(state.settings);
  const canSpeak = voiceSupported();
  const [voice, setVoice] = useState<"off" | "notice" | "starting" | "on">("off");
  const session = useRef<VoiceSession | null>(null);
  /** Kalimat sebelum mulai bicara. */
  const spokenBase = useRef("");
  const stopButton = useRef<HTMLButtonElement>(null);
  const goButton = useRef<HTMLButtonElement>(null);
  const micButton = useRef<HTMLButtonElement>(null);
  const listening = voice === "starting" || voice === "on";

  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const done = useRef(false);

  const said = step === "write" ? parseSaid(text, todayISO(), readState().transactions) : [];

  /* ---- Foto struk ---- */
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  /** Kemajuan unduhan pertama, atau null saat sudah membaca. */
  const [loading, setLoading] = useState<number | null>(0);
  const scanRun = useRef(0);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);
  useEffect(
    () => () => {
      scanRun.current = -1;
      stopScanner();
    },
    [],
  );

  const close = useCallback(() => {
    scanRun.current++;
    session.current?.cancel();
    session.current = null;
    /*
     * Ditutup berarti dibuang. Dulu kalimatnya diam-diam disimpan sebagai draf,
     * jadi ucapan yang salah selalu muncul lagi. Kalau tidak sengaja, Urungkan
     * di pemberitahuan mengembalikannya.
     */
    draft = "";
    if (!done.current && text.trim()) {
      const lost = text;
      toast.show(tr("Kalimat dibuang"), {
        action: {
          label: tr("Urungkan"),
          onClick: () => {
            draft = lost;
            sheet.say();
          },
        },
      });
    }
    done.current = true;
    onClose();
  }, [onClose, text, toast, sheet]);
  useBackToClose(open, close);
  /* Back mundur satu langkah dulu: dari hasil ke kalimat, dari merekam ke sebelum merekam. */
  const inner = open && (voice !== "off" || step === "check" || step === "scan");
  useBackToClose(inner, stepBack);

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
    const start = draft;
    draft = "";
    const before = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(start.length, start.length);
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
  const scanStop = useRef<HTMLButtonElement>(null);
  const cameFrom = useRef(step);
  useLayoutEffect(() => {
    if (step === "check") heading.current?.focus({ preventScroll: true });
    if (step === "scan") scanStop.current?.focus({ preventScroll: true });
    if (step === "write" && cameFrom.current !== "write") field.current?.focus({ preventScroll: true });
    cameFrom.current = step;
  }, [step]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (inner) stepBack();
      else close();
    }
    if (e.key !== "Tab" || !root.current) return;
    const items = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    const edge = e.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === heading.current)) return;
    e.preventDefault();
    (e.shiftKey ? items.at(-1) : items[0])?.focus();
  }

  /* Mikrofon tidak boleh tertinggal menyala setelah layar ini hilang atau aplikasi ditinggal. */
  useEffect(() => {
    const leave = () => {
      if (!document.hidden || !session.current) return;
      session.current.cancel();
      session.current = null;
      setPrevious(spokenBase.current);
      setVoice("off");
    };
    document.addEventListener("visibilitychange", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      session.current?.cancel();
      session.current = null;
    };
  }, []);
  const wasListening = useRef(false);
  useLayoutEffect(() => {
    if (listening) stopButton.current?.focus({ preventScroll: true });
    else if (wasListening.current && step === "write") (field.current?.value.trim() ? goButton : micButton).current?.focus({ preventScroll: true });
    wasListening.current = listening;
  }, [listening, step]);

  const finishing = useRef(false);
  function speak(spoken: VoiceLang, base = text) {
    session.current?.cancel();
    finishing.current = false;
    setProblem("");
    setVoice("starting");
    const before = base.trim();
    const joined = (heard: string) => [before, heard].filter(Boolean).join(/[,;.]$/.test(before) ? " " : ", ").slice(0, MAX_TEXT);
    session.current = listen(spoken, {
      ready: () => setVoice("on"),
      text: (heard) => setText(joined(heard)),
      done: (heard, why) => {
        session.current = null;
        setVoice("off");
        if (why) return setProblem(voiceMessage(why));
        setPrevious(base);
        // Berhenti sendiri karena jeda: biarkan pengguna menambah. Ditekan berhenti: langsung dipilah.
        if (finishing.current) read(joined(heard));
      },
    });
    spokenBase.current = base;
  }
  function switchLanguage(next: VoiceLang) {
    if (next === lang) return;
    actions.setSettings({ voice: next });
    setText(spokenBase.current);
    speak(next, spokenBase.current);
  }
  function startVoice() {
    if (!canSpeak) return setProblem(voiceMessage("unavailable"));
    if (!state.settings.voice) {
      setProblem("");
      return setVoice("notice");
    }
    speak(lang);
  }
  function stopListening() {
    finishing.current = true;
    session.current?.finish();
  }
  /** Batal berarti ucapannya ikut hilang, dan kalimat kembali seperti sebelum bicara. */
  function cancelListening() {
    session.current?.cancel();
    session.current = null;
    setText(spokenBase.current);
    setVoice("off");
  }
  function startOver() {
    setText(spokenBase.current);
    speak(lang, spokenBase.current);
  }
  function stepBack() {
    if (listening) cancelListening();
    else if (voice === "notice") setVoice("off");
    else {
      scanRun.current++;
      setStep("write");
    }
  }

  async function readPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Dikosongkan supaya memilih foto yang sama lagi tetap terbaca sebagai perubahan.
    e.target.value = "";
    if (!file) return;
    const run = ++scanRun.current;
    const current = () => scanRun.current === run;
    setProblem("");
    setFixing(null);
    setPhoto(URL.createObjectURL(file));
    setLoading(0);
    setStep("scan");
    try {
      const found = await scanReceipt(file, todayISO(), {
        loading: (ratio) => current() && setLoading(ratio),
        reading: () => current() && setLoading(null),
      });
      if (!current()) return;
      const past = readState().transactions;
      const amount = found.total ?? 0;
      const fromText = parseSaid(text, todayISO(), past).map(rowOf);
      setScan(found);
      setRows([
        ...fromText,
        {
          id: newId(),
          type: "out",
          amount: amount ? amount.toLocaleString("id-ID") : "",
          note: found.shop,
          date: found.date ?? todayISO(),
          categoryId: categoryFor("out", found.shop, 0, past) || kindOfShop(found.shop),
          picked: false,
        },
      ]);
      setStep("check");
    } catch (error) {
      if (!current()) return;
      setProblem(scanMessage(error instanceof ScanError ? error.problem : "unreadable"));
      setStep("write");
    }
  }

  function read(from = text) {
    if (step !== "write") return;
    const said = parseSaid(from, todayISO(), readState().transactions);
    if (!said.length) {
      setProblem(tr("Perlu minimal satu nominal, misalnya “kopi 18 ribu”."));
      if (from === text) field.current?.focus();
      return;
    }
    setRows(said.map(rowOf));
    setScan(null);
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
        if (n.picked) return n;
        const guess = categoryFor(n.type, n.note, valueOf(n), readState().transactions);
        return { ...n, categoryId: guess || (n.type === r.type ? r.categoryId : "") };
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
        if (step !== "write" || (e.target !== e.currentTarget && e.target !== frame.current)) return;
        if (inner) stepBack();
        else close();
      }}
    >
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden tabIndex={-1} aria-hidden onChange={readPhoto} />
      <input ref={gallery} type="file" accept="image/*" hidden tabIndex={-1} aria-hidden onChange={readPhoto} />
      <div ref={frame} className="lm-frame">
        {step === "write" ? (
          <>
            <div className="lm-bubble">
              {voice === "notice" ? (
                <div className="lm-notice">
                  <h2>{tr("Bicara ke Lumi")}</h2>
                  <p>{tr("Suaramu diubah jadi teks oleh layanan suara browsermu, biasanya di server Google atau Apple. ZWallet tidak merekam atau menyimpan suaramu.")}</p>
                  <div>
                    <button type="button" onClick={() => setVoice("off")}>
                      {tr("Ketik saja")}
                    </button>
                    <button
                      type="button"
                      data-main=""
                      data-autofocus
                      onClick={() => {
                        actions.setSettings({ voice: lang });
                        speak(lang);
                      }}
                    >
                      {tr("Pakai suara")}
                    </button>
                  </div>
                </div>
              ) : null}
              {listening ? (
                <div className="lm-listen">
                  <p className="lm-live">{text ? <Marked text={text} /> : voice === "on" ? tr("Aku dengarkan…") : tr("Menyiapkan mikrofon…")}</p>
                  <div aria-hidden className="lm-waves" data-on={voice === "on" ? "" : undefined}>
                    {Array.from({ length: 19 }, (_, i) => (
                      <i key={i} style={{ "--k": (0.3 + Math.abs(Math.sin(i * 1.9)) * 0.7).toFixed(2), "--at": `${-((i * 0.137) % 0.9).toFixed(2)}s` } as CSSProperties} />
                    ))}
                  </div>
                  <div role="radiogroup" aria-label={tr("Bahasa yang diucapkan")} className="lm-chips lm-lang">
                    {(["id", "en"] as const).map((l) => (
                      <button key={l} type="button" role="radio" aria-checked={l === lang} onClick={() => switchLanguage(l)}>
                        {l === "id" ? "Indonesia" : "English"}
                      </button>
                    ))}
                  </div>
                  <div className="lm-tools" data-center="">
                    <button type="button" onClick={startOver}>
                      <RotateCcw aria-hidden className="size-[17px]" />
                      {tr("Ulang dari awal")}
                    </button>
                  </div>
                </div>
              ) : null}
              {voice === "off" ? (
                <button type="button" className="lm-x" aria-label={tr("Tutup")} onClick={close}>
                  <X aria-hidden className="size-5" />
                </button>
              ) : null}
              <textarea
                hidden={voice !== "off"}
                ref={field}
                value={text}
                maxLength={MAX_TEXT}
                enterKeyHint="done"
                autoComplete="off"
                aria-label={tr("Apa saja yang kamu belanjakan?")}
                placeholder={tr("Nasi padang 25 ribu, gojek 14rb, kopi 18k")}
                onChange={(e) => {
                  setProblem("");
                  setPrevious(null);
                  setText(e.target.value);
                }}
                onKeyDown={(e) => {
                  // Enter milik keyboard yang sedang menyusun kata (IME) bukan perintah.
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  read();
                }}
              />
              <p className="lm-heard" role="status" hidden={voice !== "off"} data-bad={problem ? "" : undefined}>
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
                    : tr("Tulis seperti kamu mengucapkannya, atau ketuk mikrofon."))}
              </p>
              {voice === "off" ? (
                <div className="lm-tools">
                  <button type="button" onClick={() => camera.current?.click()}>
                    <Camera aria-hidden className="size-[17px]" />
                    {tr("Foto struk")}
                  </button>
                  <button type="button" aria-label={tr("Pilih foto struk dari galeri")} onClick={() => gallery.current?.click()}>
                    <Images aria-hidden className="size-[17px]" />
                  </button>
                  <span aria-hidden />
                  {previous !== null ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProblem("");
                        setText(previous);
                        setPrevious(null);
                      }}
                    >
                      <RotateCcw aria-hidden className="size-[17px]" />
                      {tr("Urungkan")}
                    </button>
                  ) : null}
                  {text.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProblem("");
                        setPrevious(text);
                        setText("");
                      }}
                    >
                      <Trash2 aria-hidden className="size-[17px]" />
                      {tr("Hapus semua isi")}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="lm-row">
              {listening ? (
                <button type="button" className="lm-side" aria-label={tr("Batalkan suara")} onClick={cancelListening}>
                  <X aria-hidden className="size-[22px]" />
                </button>
              ) : (
                // Selalu ada di tempat yang sama. Kalau browsernya tidak mendukung, ketukannya menjelaskan kenapa.
                <button ref={micButton} type="button" className="lm-go lm-mic" aria-label={text.trim() ? tr("Tambah dengan suara") : tr("Bicara")} disabled={voice === "notice"} onClick={startVoice}>
                  <Mic aria-hidden className="size-7" />
                </button>
              )}
              <div className="lm-stack">
                <Lumi mood={problem || listening ? "wow" : said.length ? "happy" : "idle"} size={118} fins rise />
                <Splash width={126} />
              </div>
              {listening ? (
                <button ref={stopButton} type="button" className="lm-go" data-live="" aria-label={tr("Selesai bicara")} onClick={stopListening}>
                  <span aria-hidden className="lm-stop" />
                </button>
              ) : (
                <button ref={goButton} type="button" className="lm-go lm-read" aria-label={tr("Baca kalimatnya")} data-off={said.length ? undefined : ""} onClick={() => read()}>
                  <Check aria-hidden className="size-7" strokeWidth={3} />
                </button>
              )}
            </div>
          </>
        ) : step === "scan" ? (
          <>
            <div className="lm-photo">
              {/* eslint-disable-next-line @next/next/no-img-element -- foto lokal, tidak lewat server */}
              {photo ? <img src={photo} alt="" /> : null}
              <i aria-hidden />
            </div>
            <div className="lm-row">
              <button ref={scanStop} type="button" className="lm-side" aria-label={tr("Batalkan foto")} onClick={stepBack}>
                <X aria-hidden className="size-[22px]" />
              </button>
              <div className="lm-stack">
                <Lumi mood="think" size={118} fins />
                <Splash width={126} />
              </div>
              <span aria-hidden className="lm-side lm-ghost" />
            </div>
            <p className="lm-note" role="status">
              {loading === null ? tr("Membaca setiap baris…") : tr("Menyiapkan pembaca struk…")}
            </p>
            <div aria-hidden className="lm-bar" data-busy={loading === null ? "" : undefined}>
              <i style={{ transform: `scaleX(${loading ?? 1})` }} />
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
                {problem ||
                  (!scan
                    ? tr("Ketuk untuk memperbaiki")
                    : scan.total === null
                      ? tr("Totalnya tidak terbaca. Isi dulu, ya.")
                      : scan.sure
                        ? tr("Totalnya cocok dengan isi struk")
                        : tr("Cocokkan totalnya dengan struk"))}
              </p>
              {scan?.strip ? (
                <figure className="lm-strip" data-sure={scan.sure ? "" : undefined}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- potongan foto lokal */}
                  <img src={scan.strip} alt={tr("Potongan struk di bagian total")} />
                </figure>
              ) : null}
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
              {scan ? (
                <button type="button" className="lm-back" onClick={() => camera.current?.click()}>
                  {tr("Foto ulang")}
                </button>
              ) : (
                <button type="button" className="lm-back" onClick={() => setStep("write")}>
                  {tr("Ubah kalimat")}
                </button>
              )}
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
