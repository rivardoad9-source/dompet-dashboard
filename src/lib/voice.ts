"use client";

/**
 * Pengenal suara bawaan browser (Web Speech API).
 *
 * Suaranya diolah layanan milik browser, biasanya di server Google atau Apple,
 * bukan oleh ZWallet. Karena itu pengguna diberi tahu dulu, dan aplikasi hanya
 * menerima teksnya. Perilakunya berbeda di tiap ponsel, jadi setiap sesi
 * dijaga penjaga waktu: layar tidak boleh macet di "mendengarkan".
 */
interface SpeechAlternative {
  transcript: string;
}
export interface SpeechResults {
  length: number;
  [index: number]: { 0: SpeechAlternative };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: { results: SpeechResults }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type VoiceLang = "id" | "en";
export type VoiceProblem = "denied" | "silent" | "offline" | "unavailable";

function recognizer(): (new () => Recognition) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const voiceSupported = () => Boolean(recognizer());

/**
 * Menyatukan potongan hasil. Chrome Android kadang mengirim kalimat yang sama
 * berulang dengan versi makin panjang ("nasi", "nasi padang"), dan tanpa ini
 * satu belanja akan tercatat dua kali.
 */
export function joinHeard(results: SpeechResults): string {
  let text = "";
  for (let i = 0; i < results.length; i++) {
    const piece = results[i][0].transcript.trim();
    if (!piece) continue;
    const [a, b] = [text.toLowerCase(), piece.toLowerCase()];
    const words = (s: string) => s.split(/\s+/);
    // Versi panjang kadang mengoreksi kata di tengahnya, jadi cukup kata pertamanya yang sama.
    const longer = words(b).length > words(a).length && words(b)[0] === words(a)[0];
    if (b.startsWith(a) || longer) text = piece;
    else if (!a.startsWith(b)) text += ` ${piece}`;
  }
  return text.trim();
}

const PROBLEMS: Record<string, VoiceProblem> = {
  "not-allowed": "denied",
  "audio-capture": "denied",
  "no-speech": "silent",
  network: "offline",
};

/** Longgar, karena `onstart` baru datang setelah pengguna menjawab permintaan izin mikrofon. */
const START_WITHIN = 20_000;
const LISTEN_WITHIN = 60_000;
const END_WITHIN = 1500;

export interface VoiceSession {
  /** Berhenti mendengarkan dan ambil yang sudah terdengar. */
  finish: () => void;
  /** Batal tanpa memanggil apa pun lagi. */
  cancel: () => void;
}

/** Harus dipanggil langsung dari ketukan pengguna. `onDone` dipanggil tepat sekali, kecuali dibatalkan. */
export function listen(
  lang: VoiceLang,
  on: { ready: () => void; text: (heard: string) => void; done: (heard: string, problem?: VoiceProblem) => void },
): VoiceSession {
  const Ctor = recognizer();
  let heard = "";
  let closed = false;
  let problem: VoiceProblem | undefined;
  let timer = 0;
  let rec: Recognition | null = null;

  const release = () => {
    window.clearTimeout(timer);
    if (rec) rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
  };
  const kill = () => {
    try {
      rec?.abort();
    } catch {
      // Sudah berhenti sendiri.
    }
  };
  const done = () => {
    if (closed) return;
    closed = true;
    release();
    kill();
    on.done(heard, heard ? undefined : (problem ?? "silent"));
  };
  const fail = (why: VoiceProblem) => {
    problem = why;
    // Ditunda satu putaran supaya pemanggil sudah memegang sesinya.
    timer = window.setTimeout(done, 0);
  };

  if (!Ctor) fail("unavailable");
  else if (navigator.onLine === false) fail("offline");
  else {
    rec = new Ctor();
    rec.lang = lang === "id" ? "id-ID" : "en-US";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(done, LISTEN_WITHIN);
      on.ready();
    };
    rec.onresult = (e) => {
      const next = joinHeard(e.results);
      if (!next) return;
      heard = next;
      on.text(heard);
    };
    rec.onerror = (e) => {
      problem = PROBLEMS[e.error] ?? "unavailable";
      // `onend` seharusnya menyusul, tapi tidak selalu.
      window.clearTimeout(timer);
      timer = window.setTimeout(done, 400);
    };
    rec.onend = done;
    // Aplikasi iPhone yang dipasang bisa menerima start() lalu diam selamanya.
    timer = window.setTimeout(() => {
      problem = "unavailable";
      done();
    }, START_WITHIN);
    try {
      rec.start();
    } catch {
      window.clearTimeout(timer);
      fail("unavailable");
    }
  }

  return {
    finish() {
      if (closed) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(done, END_WITHIN);
      try {
        rec?.stop();
      } catch {
        done();
      }
    },
    cancel() {
      if (closed) return;
      closed = true;
      release();
      kill();
    },
  };
}
