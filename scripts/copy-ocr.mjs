/**
 * Menyalin mesin baca struk (Tesseract) ke `public/ocr`.
 *
 * Bawaannya Tesseract mengunduh berkas ini dari CDN pihak ketiga. Disajikan
 * dari domain sendiri supaya tidak ada layanan luar yang terlibat saat struk
 * dibaca, dan supaya service worker bisa menyimpannya untuk dipakai offline.
 */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const root = (name) => dirname(require.resolve(`${name}/package.json`));
const out = new URL("../public/ocr/", import.meta.url).pathname;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root("tesseract.js"), "dist/worker.min.js"), join(out, "worker.min.js"));
for (const build of ["lstm", "simd-lstm", "relaxedsimd-lstm"]) {
  const file = `tesseract-core-${build}.wasm.js`;
  cpSync(join(root("tesseract.js-core"), file), join(out, file));
}
cpSync(join(root("@tesseract.js-data/ind"), "4.0.0_best_int/ind.traineddata.gz"), join(out, "ind.traineddata.gz"));
