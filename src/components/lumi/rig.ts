/**
 * Mesin gerak Lumi. Badannya digambar ulang di atas tulang punggung setiap
 * frame, jadi melentur sebagai satu tubuh, bukan gambar yang digeser.
 *
 * Tiga hal yang menjaganya halus:
 * - suasana hati tidak pernah berganti mendadak. Setiap suasana punya bobot
 *   0..1 yang bergerak perlahan, dan semua target adalah campuran bobot itu;
 * - pegas dihitung per 1/120 detik, jadi geraknya sama di layar 60 dan 120 Hz
 *   dan tidak meledak setelah frame yang terlambat;
 * - saat tidak ada yang menyentuh layar geraknya mereda lalu loop berhenti,
 *   supaya maskot tidak menghabiskan baterai.
 */
export type Mood = "idle" | "happy" | "wow" | "think" | "sleep";

type Pt = [x: number, y: number];
type Joint = [x: number, y: number, angle: number];

const MOODS: Mood[] = ["idle", "happy", "wow", "think", "sleep"];
/* mulut, kelopak atas, kelopak bawah, tekuk, tinggi, ayun, tempo, sirip */
const POSE: Record<Mood, readonly number[]> = {
  idle: [0, 15, 15, 0.02, 1, 0.05, 1.5, 0.62],
  happy: [0.95, 14, -6, 0.03, 1.035, 0.1, 3.9, -0.85],
  wow: [0.9, 17, 17, 0, 1.07, 0.035, 2, -0.6],
  think: [0, 14, 14, 0.03, 1, 0.075, 2.6, 0.1],
  sleep: [0, -4, 8, 0.2, 0.95, 0.025, 0.8, 0.95],
};
const [MOUTH, LID_TOP, LID_LOW, BEND, TALL, SWAY, TEMPO, FIN] = [0, 1, 2, 3, 4, 5, 6, 7];

const DEG = 180 / Math.PI;
const STEP = 1 / 120;
const JOINTS = 16;
const LENGTH = 166;
const HEAD = 0.67;
const HEAD_WIDTH = 55;
const WIDTHS: Pt[] = [[0, 38], [0.14, 46], [0.32, 42], [0.45, 42], [HEAD, HEAD_WIDTH]];
const OUTLINE = [0.02, 0.1, 0.2, 0.32, 0.44, 0.56, ...[0, 0.3, 0.55, 0.75, 0.89, 0.97].map((v) => HEAD + (1 - HEAD) * v)];
const BELLY = [-0.05, 0.06, 0.16, 0.26, 0.34];
const BELLY_TOP = 0.42;
/** Tenang selama ini, lalu geraknya mereda dan berhenti. */
const REST_AFTER = 8;

const n1 = (v: number) => v.toFixed(1);

function halfWidth(s: number): number {
  if (s >= HEAD) return HEAD_WIDTH * Math.sqrt(Math.max(0, 1 - ((s - HEAD) / (1 - HEAD)) ** 2));
  for (let i = 1; i < WIDTHS.length; i++) {
    if (s > WIDTHS[i][0]) continue;
    const [a, b] = [WIDTHS[i - 1], WIDTHS[i]];
    const k = Math.max(0, (s - a[0]) / (b[0] - a[0]));
    return a[1] + (b[1] - a[1]) * k * k * (3 - 2 * k);
  }
  return HEAD_WIDTH;
}

/** Kurva mulus melewati semua titik (Catmull-Rom menjadi Bezier). */
function smooth(p: Pt[], closed = false): string {
  const n = p.length;
  const at = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${n1(p[0][0])} ${n1(p[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return closed ? `${d}Z` : d;
}

class Spring {
  v = 0;
  constructor(public x: number, private stiffness: number, private damping: number) {}
  step(to: number, dt: number) {
    this.v += ((to - this.x) * this.stiffness - this.v * this.damping) * dt;
    this.x += this.v * dt;
  }
}

/* ---- Satu loop untuk semua Lumi di layar ---- */
const pointer = { x: 0, y: 0, at: -1e9 };
let touchedAt = 0;
const rigs = new Set<LumiRig>();
let frame = 0;
let last = 0;
/**
 * Lumi di tombol + menumpang di atas menu kaca, jadi setiap gambarnya memaksa
 * buram menu dihitung ulang. Karena itu ia digambar 30 kali sedetik, penuh
 * hanya sebentar saat bereaksi, dan diam selama halaman digulir.
 */
const CALM_FRAME = 1 / 30 - 0.004;
const LIVELY_FOR = 1.2;
const AFTER_SCROLL = 160;
let livelyUntil = 0;
let scrolling = 0;

function lively() {
  livelyUntil = performance.now() / 1000 + LIVELY_FOR;
}

function tick(ms: number) {
  frame = 0;
  const now = ms / 1000;
  const covered = [...rigs].some((r) => r.front);
  if (!covered) {
    if (scrolling) return;
    if (now > livelyUntil && now - last < CALM_FRAME) {
      frame = requestAnimationFrame(tick);
      return;
    }
  }
  const dt = Math.min(0.05, Math.max(0, now - last));
  last = now;
  let moving = false;
  // Yang tertutup layar catat tidak digambar: setiap perubahannya memaksa seluruh latar buram dihitung ulang.
  for (const r of rigs) if (!covered || r.front) moving = r.frame(now, dt) || moving;
  if (moving) frame = requestAnimationFrame(tick);
}

function wake() {
  touchedAt = performance.now() / 1000;
  if (frame || !rigs.size || document.hidden) return;
  last = touchedAt;
  frame = requestAnimationFrame(tick);
}

function onScroll() {
  window.clearTimeout(scrolling);
  scrolling = window.setTimeout(() => {
    scrolling = 0;
    wake();
  }, AFTER_SCROLL);
}

function onPointer(e: PointerEvent) {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.at = performance.now() / 1000;
  wake();
}

function onVisible() {
  if (document.hidden) {
    cancelAnimationFrame(frame);
    frame = 0;
  } else wake();
}

function listen(on: boolean) {
  const f = on ? "addEventListener" : "removeEventListener";
  window[f]("pointermove", onPointer as EventListener, { passive: true });
  window[f]("pointerdown", onPointer as EventListener, { passive: true });
  document[f]("scroll", onScroll, { capture: true, passive: true });
  document[f]("visibilitychange", onVisible);
}

export interface RigOptions {
  mood: Mood;
  /** Muncul dari bawah saat pertama dipasang. */
  rise?: boolean;
  still?: boolean;
}

export class LumiRig {
  /** Berada di layar catat, di atas segalanya. */
  readonly front: boolean;
  private parts: Record<string, SVGElement>;
  private weight: Record<Mood, number>;
  private mood: Mood;
  private still: boolean;
  private look = [new Spring(0, 70, 15), new Spring(0, 70, 15)];
  private turn = [new Spring(0, 26, 9), new Spring(0, 26, 9)];
  private rise: Spring;
  private squash = new Spring(0, 120, 11);
  private tilt = new Spring(0, 22, 7.5);
  private phase = Math.random() * 6;
  private energy = 1;
  private glance: Pt = [0, 0];
  private glanceAt = 0;
  private tiltTo = 0;
  private tiltUntil = 0;
  private blinkAt = 0;

  constructor(private svg: SVGSVGElement, { mood, rise = false, still = false }: RigOptions) {
    this.parts = {};
    this.front = Boolean(svg.closest(".lm-over"));
    svg.querySelectorAll<SVGElement>("[data-p]").forEach((el) => (this.parts[el.dataset.p!] = el));
    this.mood = mood;
    this.still = still;
    this.weight = { idle: 0, happy: 0, wow: 0, think: 0, sleep: 0, [mood]: 1 };
    this.rise = new Spring(rise && !still ? 1 : 0, 60, 12);
    const now = performance.now() / 1000;
    this.glanceAt = now + 0.8;
    this.blinkAt = now + 1.5;
    this.draw(now);
    if (still) return;
    if (!rigs.size) listen(true);
    rigs.add(this);
    lively();
    wake();
  }

  destroy() {
    if (!rigs.delete(this) || rigs.size) return;
    listen(false);
    cancelAnimationFrame(frame);
    frame = 0;
  }

  setMood(mood: Mood) {
    if (mood === this.mood) return;
    this.mood = mood;
    if (this.still) {
      for (const m of MOODS) this.weight[m] = m === mood ? 1 : 0;
      this.draw(0);
      return;
    }
    this.squash.v -= 0.7;
    lively();
    wake();
  }

  /** Memantul pelan, misalnya saat disentuh. */
  poke() {
    this.squash.v -= 1.9;
    lively();
    if (!this.still) wake();
  }

  /** Mengembalikan false kalau sudah benar-benar diam. */
  frame(now: number, dt: number): boolean {
    const resting = now - touchedAt > REST_AFTER && (this.mood === "idle" || this.mood === "sleep");
    this.energy += ((resting ? 0 : 1) - this.energy) * (1 - Math.exp(-dt * 1.6));
    for (let left = dt; left > 1e-6; left -= STEP) this.advance(now, Math.min(STEP, left));
    this.draw(now);
    // Jangan berhenti di tengah kedipan.
    const blinking = this.blinkAt - now < 0.25 && this.blinkAt > now;
    return !(resting && this.energy < 0.01 && !blinking);
  }

  private pose(i: number): number {
    let v = 0;
    let sum = 0;
    for (const m of MOODS) {
      v += this.weight[m] * POSE[m][i];
      sum += this.weight[m];
    }
    return v / sum;
  }

  private advance(now: number, dt: number) {
    const w = this.weight;
    for (const m of MOODS) w[m] += ((m === this.mood ? 1 : 0) - w[m]) * (1 - Math.exp(-dt * 7));
    this.phase += this.pose(TEMPO) * dt * (0.35 + 0.65 * this.energy);

    if (now > this.glanceAt) {
      this.glanceAt = now + 2.2 + Math.random() * 3;
      const home = Math.random() < 0.45;
      this.glance = home ? [0, 0] : [Math.random() * 1.6 - 0.8, Math.random() - 0.5];
      if (Math.random() < 0.25) {
        this.tiltTo = Math.random() < 0.5 ? -0.2 : 0.2;
        this.tiltUntil = now + 1.6;
      }
    }
    let gx = this.glance[0];
    let gy = this.glance[1];
    if (now - pointer.at < 2) {
      const r = this.svg.getBoundingClientRect();
      const x = pointer.x - r.left - r.width / 2;
      const y = pointer.y - r.top - r.height * 0.38;
      const l = Math.hypot(x, y) || 1;
      const k = Math.min(1, l / 90) / l;
      gx = x * k;
      gy = y * k;
    }
    const orbit = now * 4.4;
    gx = (gx + (Math.cos(orbit) * 0.9 - gx) * w.think) * (1 - w.sleep) * this.energy;
    gy = (gy + (-0.3 + Math.sin(orbit) * 0.5 - gy) * w.think) * (1 - w.sleep) * this.energy + 0.6 * w.sleep;
    this.look[0].step(gx, dt);
    this.look[1].step(gy, dt);
    this.turn[0].step(gx, dt);
    this.turn[1].step(gy, dt);
    this.tilt.step(now < this.tiltUntil ? this.tiltTo * (1 - w.sleep) : 0, dt);
    this.squash.step(0, dt);
    this.rise.step(0, dt);
  }

  private draw(now: number) {
    const w = this.weight;
    const P = this.parts;
    const turnX = this.turn[0].x;
    const turnY = this.turn[1].x;
    const set = (k: string, d: string) => P[k].setAttribute("d", d);
    const place = (k: string, x: number, y: number, r = 0, sx = 1, sy = sx) =>
      P[k].setAttribute("transform", `translate(${n1(x)} ${n1(y)}) rotate(${n1(r)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);

    /* Pantulan bahagia memakai (1 - cos), bukan |sin|, supaya tidak menyentak di titik terendah. */
    const bounce = (1 - Math.cos(this.phase * 2)) / 2;
    const breath = Math.sin(this.phase * 1.25) * 0.011 * this.energy;
    const tall = Math.max(0.7, this.pose(TALL) + this.squash.x * 0.8 + breath + (bounce - 0.5) * 0.05 * w.happy);
    const wide = 1 / Math.sqrt(tall);
    const sway = this.pose(SWAY) * this.energy;
    const bend = this.pose(BEND) + this.tilt.x;

    /* ---- Tulang punggung ---- */
    const spine: Joint[] = [];
    let x = 105;
    let y = 206 + Math.max(0, this.rise.x) * 190 - bounce * 7 * w.happy;
    const seg = (LENGTH * tall) / JOINTS;
    for (let i = 0; i <= JOINTS; i++) {
      const s = i / JOINTS;
      const a = bend * (s * 1.3 - 0.12) + turnX * 0.11 * s + Math.sin(this.phase - s * 1.9) * sway * (0.35 + s) * 1.3;
      spine.push([x, y, a]);
      x += Math.sin(a) * seg;
      y -= Math.cos(a) * seg;
    }
    const at = (s: number, u: number): Joint => {
      const q = Math.max(0, Math.min(JOINTS - 1e-6, s * JOINTS));
      const i = Math.floor(q);
      const k = q - i;
      const [a, b] = [spine[i], spine[i + 1]];
      const an = a[2] + (b[2] - a[2]) * k;
      const o = halfWidth(s) * wide * u;
      return [a[0] + (b[0] - a[0]) * k + Math.cos(an) * o, a[1] + (b[1] - a[1]) * k + Math.sin(an) * o, an];
    };
    const pt = (s: number, u: number): Pt => {
      if (s >= 0) return [at(s, u)[0], at(s, u)[1]];
      const j = at(0, u * 0.8);
      return [j[0], j[1] + 6];
    };

    const foot = halfWidth(0) * wide * 0.45;
    const base = spine[0];
    set("body", smooth([...OUTLINE.map((s) => pt(s, -1)), pt(0.999, 0), ...OUTLINE.map((s) => pt(s, 1)).reverse(), [base[0] + foot, base[1] + 6], [base[0] - foot, base[1] + 6]], true));
    const shift = turnX * 0.13;
    const edge = (s: number) => 0.6 * Math.sqrt(1 - (Math.max(0, s) / BELLY_TOP) ** 2.4 * 0.96);
    set("belly", smooth([...BELLY.map((s) => pt(s, shift - edge(s))), pt(BELLY_TOP, shift - 0.1), pt(BELLY_TOP, shift + 0.1), ...BELLY.map((s) => pt(s, shift + edge(s))).reverse()], true));
    const crown = (v: number) => HEAD + (1 - HEAD) * v;
    set("shine", smooth([pt(crown(0.08), -0.74), pt(crown(0.36), -0.74), pt(crown(0.6), -0.7)]));

    /* ---- Kepala ---- */
    const neck = at(0.69, 0);
    place("head", neck[0], neck[1], neck[2] * DEG);
    const X = turnX * 9;
    const Y = turnY * 6;
    const until = this.blinkAt - now;
    let blink = 1;
    if (!this.still && until < 0.2) {
      blink = until <= 0 ? 1 : (1 + Math.cos((until / 0.2) * 2 * Math.PI)) / 2;
      if (until <= 0) this.blinkAt = now + 2.4 + Math.random() * 3.4;
    }
    blink += (1 - blink) * Math.min(1, w.sleep + w.happy);
    const top = this.pose(LID_TOP);
    const low = this.pose(LID_LOW);
    const open = Math.max(0, Math.min(1, (top + low - 12) / 14)) * blink;
    for (const side of [-1, 1]) {
      const k = side < 0 ? "1" : "2";
      const [T, B] = [n1(-top * blink * 1.25), n1(low * blink * 1.25)];
      set(`eye${k}`, `M-10.5 0C-9.45 ${T} 9.45 ${T} 10.5 0C9.45 ${B} -9.45 ${B} -10.5 0Z`);
      place(`e${k}`, side * 27 + X - side * Math.abs(turnX) * 1.5, -4 + Y, 0, 1.06 * (1 - side * turnX * 0.07));
      place(`g${k}`, this.look[0].x * 3.4, this.look[1].x * 4, 0, open);
      place(`c${k}`, side * 39 + X * 1.15 - side * Math.abs(turnX) * 3, 13 + Y);
    }

    /* ---- Moncong dan mulut ---- */
    const m = Math.max(0, this.pose(MOUTH) + Math.sin(this.phase * 2) * 0.05 * w.happy);
    const bx = X * 1.85;
    const by = 17 + Y * 1.7 - m * 4;
    const path = (...p: number[]) => p.map((v, i) => n1(v + (i % 2 ? by : bx))).join(" ");
    set("jaw", `M${path(-25, 4)}C${path(-25, 20 + m * 19, -12, 25 + m * 24, 0, 25 + m * 24)}C${path(12, 25 + m * 24, 25, 20 + m * 19, 25, 4)}Z`);
    const h = m * 22.5;
    const half = 18 * (1 - 0.2 * w.wow);
    set("mouth", m > 0.03 ? `M${path(-half, 13)}C${path(-half * 0.5, 16, half * 0.5, 16, half, 13)}C${path(half, 13 + h * 1.25, -half, 13 + h * 1.25, -half, 13)}Z` : "");
    const [ty, tw] = [13 + h * 0.72, half * 0.62];
    set("tongue", m > 0.3 ? `M${path(-tw, ty)}C${path(-half * 0.3, 13 + h * 0.42, half * 0.3, 13 + h * 0.42, tw, ty)}C${path(half * 0.3, 13 + h, -half * 0.3, 13 + h, -tw, ty)}Z` : "");
    set("lip", `M${path(-18, 13)}C${path(-12.6, 21.4, -3.6, 21.4, 0, 17.5)}C${path(3.6, 21.4, 12.6, 21.4, 18, 13)}`);
    P.lip.setAttribute("opacity", Math.max(0, 1 - m * 6).toFixed(2));
    set("beak", `M${path(-27, 4)}C${path(-27, -12, -13, -17, 0, -17)}C${path(13, -17, 27, -12, 27, 4)}C${path(27, 13, 14, 15.5, 0, 15.5)}C${path(-14, 15.5, -27, 13, -27, 4)}Z`);
    set("gloss", `M${path(-12, -9)}C${path(-6, -12, 2, -12, 7, -10.5)}`);

    /* ---- Sirip dan ekor ---- */
    const back = at(0.955, -turnX * 0.7);
    place("dorsal", back[0], back[1], back[2] * DEG - turnX * 16 + (spine[12][2] - spine[6][2]) * 80, 0.86);
    if (!P.finR) return;
    const flap = this.pose(FIN) + Math.sin(this.phase - 0.7) * 0.16 * this.energy + Math.sin(this.phase * 2.6) * 0.28 * w.happy;
    const stir = Math.sin(now * 4.4) * 0.42 * w.think;
    const r = at(0.36, 0.86);
    const l = at(0.36, -0.86);
    place("finR", r[0] - turnX * 2, r[1], (r[2] + flap + stir) * DEG);
    place("finL", l[0] - turnX * 2, l[1], (l[2] - flap + stir) * DEG, -1, 1);
    const root = at(0.1, 0.8);
    const wag = 1 + Math.sin(this.phase * 1.1 - 1) * 0.18 * this.energy;
    const tail = (tx: number, ty2: number): Pt => {
      const a = wag * (0.45 - ty2 / 70);
      return [root[0] + 6 + tx * Math.cos(a) - ty2 * Math.sin(a), root[1] + tx * Math.sin(a) + ty2 * Math.cos(a)];
    };
    set("tail", smooth([tail(-10, 14), tail(-7, -14), tail(-9, -32), tail(-24, -43), tail(-25, -54), tail(-11, -55), tail(0, -47), tail(11, -55), tail(25, -54), tail(24, -43), tail(9, -32), tail(8, -14), tail(12, 14)], true));
  }
}
