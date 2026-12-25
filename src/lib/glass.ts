"use client";

/**
 * Perilaku tombol kaca (`.zg` di glass.css): isian putih dari titik sentuh,
 * pembiasan latar di tepi, dan cahaya tepi yang bergeser saat digulir.
 */

const NS = "http://www.w3.org/2000/svg";
const made = new Set<string>();
const lenses = new Set<HTMLElement>();
let host: SVGSVGElement | null = null;
/** Mati untuk sesi ini kalau perangkatnya terbukti kewalahan. */
let heavy = false;

/** Hanya Chromium yang bisa memakai filter SVG sebagai `backdrop-filter`; yang lain tetap memakai buram dari CSS. */
const canBend = () => !heavy && "chrome" in window && CSS.supports("backdrop-filter", "url(#x)") && !matchMedia("(prefers-reduced-transparency: reduce)").matches;

/** Peta lensa: makin dekat tepi, makin kuat gambar di belakangnya ditarik ke dalam. */
function lensMap(w: number, h: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(w, h);
  const r = Math.min(w, h) / 2;
  const depth = Math.min(r, 20);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i + 0.5 - w / 2;
      const y = j + 0.5 - h / 2;
      const ox = Math.max(Math.abs(x) - (w / 2 - r), 0);
      const oy = Math.max(Math.abs(y) - (h / 2 - r), 0);
      const far = Math.hypot(ox, oy);
      const pull = Math.max(0, 1 - (r - far) / depth) ** 3 / (far || 1);
      const o = (j * w + i) * 4;
      image.data[o] = 128 - Math.sign(x) * ox * pull * 127;
      image.data[o + 1] = 128 - Math.sign(y) * oy * pull * 127;
      image.data[o + 2] = 128;
      image.data[o + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

function filterFor(w: number, h: number, scale: number): string {
  const id = `zg${w}x${h}`;
  if (made.has(id)) return id;
  const map = lensMap(w, h);
  if (!map) return "";
  if (!host) {
    host = document.createElementNS(NS, "svg");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    document.body.append(host);
  }
  const box = `x="0" y="0" width="${w}" height="${h}"`;
  host.insertAdjacentHTML(
    "beforeend",
    `<filter id="${id}" ${box} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${map}" ${box} result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/></filter>`,
  );
  made.add(id);
  return id;
}

function bend(el: HTMLElement) {
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  if (!w || !h) return;
  const wide = w > h * 2;
  const id = canBend() ? filterFor(w, h, wide ? 46 : 34) : "";
  el.style.backdropFilter = id ? `url(#${id}) blur(${wide ? 8 : 0.6}px) saturate(${wide ? 135 : 112}%)` : "";
}

/** Ref untuk kaca yang membiaskan latarnya. */
export function lens(el: HTMLElement | null) {
  if (!el) return;
  lenses.add(el);
  // Menunggu animasi masuk layarnya selesai: menyalakan filter di tengahnya membuat gerakannya tersendat.
  const watch = new ResizeObserver(() => bend(el));
  const start = window.setTimeout(() => watch.observe(el), 700);
  return () => {
    window.clearTimeout(start);
    watch.disconnect();
    lenses.delete(el);
  };
}

/** Dipasang sekali untuk seluruh aplikasi. */
export function startGlass(): () => void {
  let held: HTMLElement | null = null;
  const press = (e: PointerEvent) => {
    const hit = (e.target as Element | null)?.closest?.<HTMLElement>("button, a");
    const el = hit?.matches(".zg") ? hit : hit?.querySelector<HTMLElement>(".zg");
    if (!el || e.button) return;
    release();
    const r = el.getBoundingClientRect();
    const at = (v: number) => `${Math.min(100, Math.max(0, v * 100))}%`;
    el.style.setProperty("--px", at((e.clientX - r.left) / r.width));
    el.style.setProperty("--py", at((e.clientY - r.top) / r.height));
    el.dataset.press = "";
    held = el;
  };
  // Ditahan sebentar supaya ketukan cepat tetap terlihat.
  const release = () => {
    const el = held;
    held = null;
    if (el) window.setTimeout(() => el !== held && delete el.dataset.press, 90);
  };

  /* Cahaya tepi ikut gulir, sambil menghitung apakah perangkatnya sanggup. */
  let raf = 0;
  let last = 0;
  let slow = 0;
  let seen = 0;
  const turn = (now: number) => {
    raf = 0;
    const gap = now - last;
    last = now;
    if (!heavy && gap < 200) {
      seen++;
      if (gap > 30) slow++;
      if (seen >= 60) {
        if (slow > 24) {
          heavy = true;
          lenses.forEach(bend);
        }
        seen = slow = 0;
      }
    }
    if (heavy) return;
    const angle = `${((scrollTop * 0.22) % 360).toFixed(1)}deg`;
    lenses.forEach((el) => el.style.setProperty("--a", angle));
  };
  let scrollTop = 0;
  const scroll = (e: Event) => {
    scrollTop = e.target instanceof HTMLElement ? e.target.scrollTop : window.scrollY;
    raf ||= requestAnimationFrame(turn);
  };

  document.addEventListener("pointerdown", press, true);
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  return () => {
    document.removeEventListener("pointerdown", press, true);
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", release, true);
    document.removeEventListener("scroll", scroll, true);
    cancelAnimationFrame(raf);
  };
}
