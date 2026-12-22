import { beforeEach, expect, it, vi } from "vitest";
import { RESCUE_KEY } from "./durability";

const KEY = "dompet.state.v1";

/** localStorage di memori, dengan kuota supaya kegagalan menulis bisa diuji. */
function fakeStorage(quota = Infinity) {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem(k: string, v: string) {
      let used = v.length;
      m.forEach((x, y) => (used += y === k ? 0 : x.length));
      if (used > quota) throw new Error("QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
}

async function open(raw: string | null, quota?: number) {
  vi.resetModules();
  const localStorage = fakeStorage(quota);
  if (raw !== null) localStorage.setItem(KEY, raw);
  vi.stubGlobal("window", { localStorage, location: { search: "" } });
  vi.stubGlobal("document", { documentElement: { dataset: {} }, querySelector: () => null });
  const store = await import("./store");
  store.hydrateStore();
  return { ...store, ls: localStorage };
}

const row = { id: "3f0c8a52-6f0e-4d5c-9b1a-1c2d3e4f5a6b", type: "out", amount: 25_000, categoryId: "makanan", note: "Nasi padang", date: "2026-12-01", createdAt: 1 };
const saved = (transactions: unknown[]) => JSON.stringify({ transactions, budgets: [], goals: [], settings: { language: "id", uiVersion: 4 } });
const add = (s: Awaited<ReturnType<typeof open>>) => s.actions.addTransaction({ type: "out", amount: 10_000, categoryId: "makanan", note: "Baru", date: "2026-12-02" });

beforeEach(() => void vi.unstubAllGlobals());

it("data sehat dibaca utuh tanpa salinan penyelamat", async () => {
  const s = await open(saved([row]));
  expect(s.readState().transactions).toHaveLength(1);
  expect(s.ls.getItem(RESCUE_KEY)).toBeNull();
});

it.each([
  ["JSON terpotong", saved([row]).slice(0, -30)],
  ["bentuk tidak dikenal", JSON.stringify({ transactions: { 0: row } })],
  ["bukan objek", "42"],
])("%s: isi asli selamat setelah transaksi baru dicatat", async (_, raw) => {
  const s = await open(raw);
  add(s);
  expect(s.ls.getItem(RESCUE_KEY)).toBe(raw);
  expect(JSON.parse(s.ls.getItem(KEY)!).transactions).toHaveLength(1);
  expect(s.rescueCopies()).toEqual([raw]);
});

it("satu baris cacat tidak menjatuhkan baris lain, dan aslinya disalin", async () => {
  const raw = saved([row, null, { ...row, amount: null }, { ...row, date: "kemarin" }]);
  const s = await open(raw);
  expect(s.readState().transactions).toHaveLength(1);
  expect(s.ls.getItem(RESCUE_KEY)).toBe(raw);
});

it("kalau salinan tidak muat, data asli tidak pernah ditimpa sampai pengguna memutuskan", async () => {
  const raw = saved(Array(40).fill(row)).slice(0, -5);
  const s = await open(raw, raw.length + 10);
  add(s);
  expect(s.ls.getItem(KEY)).toBe(raw);
  expect(s.rescueCopies()).toEqual([raw]);
  s.actions.discardRescue();
  expect(s.ls.getItem(KEY)).not.toBe(raw);
});

it("kerusakan kedua tidak menimpa salinan pertama", async () => {
  const s = await open("{rusak kedua");
  s.ls.setItem(RESCUE_KEY, "{rusak pertama");
  const { keepRescue, listRescues } = await import("./durability");
  expect(keepRescue("{rusak ketiga")).toBe(true);
  expect(listRescues().map((r) => r.raw)).toEqual(expect.arrayContaining(["{rusak pertama", "{rusak ketiga"]));
});
