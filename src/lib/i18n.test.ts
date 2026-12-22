import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { EN } from "./i18n-en";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) && !/i18n|\.test\./.test(e.name) ? [path] : [];
  });
}

/** Isi `tr("…")`, termasuk pilihan `tr(a ? "…" : "…")`. */
const CALL = /\btr\(\s*(?:[^"()]*\?\s*)?"((?:[^"\\]|\\.)*)"(?:\s*:\s*"((?:[^"\\]|\\.)*)")?/g;

it("setiap teks punya terjemahan Inggris dengan variabel yang sama", () => {
  const keys = new Set<string>();
  for (const file of sources("src")) for (const m of readFileSync(file, "utf8").matchAll(CALL)) for (const k of [m[1], m[2]]) if (k) keys.add(JSON.parse(`"${k}"`));
  expect(keys.size).toBeGreaterThan(200);
  expect([...keys].filter((k) => !(k in EN))).toEqual([]);
  const vars = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join();
  expect([...keys].filter((k) => vars(k) !== vars(EN[k]))).toEqual([]);
});
