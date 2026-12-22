/**
 * Air yang ikut bergerak saat halaman digulir. Dua hal yang disimpan: `tilt`,
 * permukaan yang miring lalu berayun balik seperti air di gelas, dan `energy`,
 * riak kecil yang mereda sendiri. Diam sepenuhnya kalau tidak ada yang bergerak.
 */
export interface Water {
  tilt: number;
  speed: number;
  energy: number;
  phase: number;
}

export const still = (): Water => ({ tilt: 0, speed: 0, energy: 0, phase: 0 });

const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));

/** Dorongan dari gulir sejauh `dy` piksel. Gulir cepat dibatasi supaya tidak tumpah ke teks. */
export function push(w: Water, dy: number) {
  w.speed = clamp(w.speed + clamp(dy, 60) * 0.9, 70);
  w.energy = Math.min(1, w.energy + Math.abs(dy) / 130);
}

/** Maju `dt` detik. @returns false kalau airnya sudah tenang. */
export function step(w: Water, dt: number): boolean {
  w.speed += (-60 * w.tilt - 4.5 * w.speed) * dt;
  w.tilt = clamp(w.tilt + w.speed * dt, 6);
  w.energy *= Math.exp(-dt / 0.9);
  w.phase += dt * (2 + w.energy * 5);
  if (w.energy > 0.01 || Math.abs(w.tilt) > 0.05 || Math.abs(w.speed) > 0.5) return true;
  Object.assign(w, still(), { phase: w.phase });
  return false;
}

/** Simpangan permukaan di posisi `x` (0 kiri, 1 kanan). Lapisan dalam bergerak lebih sedikit. */
export function lift(w: Water, x: number, layer: number, layers: number): number {
  const depth = 1 - (layer / Math.max(1, layers)) * 0.6;
  return depth * (w.tilt * Math.cos(Math.PI * x) + w.energy * (3.6 * Math.sin(x * 9 + w.phase + layer * 1.7) + 1.5 * Math.sin(x * 17 - w.phase * 1.6 + layer)));
}
