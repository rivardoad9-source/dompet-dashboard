import { describe, expect, it } from "vitest";
import { cashCheckDue, categoryFromNote, guessCategory, missedDay, usualNow } from "./guess";
import type { Transaction } from "./types";

const t = (note: string, categoryId: string, date: string, type: "in" | "out" = "out"): Transaction => ({ id: note + date, type, amount: 1, note, date, categoryId, createdAt: 0 });
const list = [t("Gojek", "transport", "2026-11-01"), t("gojek", "hiburan", "2026-10-01"), t("Bonus", "bonus", "2026-11-02", "in")];

it("memakai kategori terakhir dari catatan yang sama", () => {
  expect(categoryFromNote(list, "out", " GOJEK ")).toBe("transport");
});

it("tidak menebak kalau tidak ada yang persis sama", () => {
  expect(categoryFromNote(list, "out", "goj")).toBeNull();
  expect(categoryFromNote(list, "out", "")).toBeNull();
  expect(categoryFromNote(list, "out", "bonus")).toBeNull();
});

it("tidak memilih kategori yang tidak dikenal aplikasi", () => {
  expect(categoryFromNote([t("Parkir", "kategori-asing", "2026-11-01")], "out", "parkir")).toBeNull();
});

describe("kebiasaan dan tebakan", () => {
  const now = new Date("2026-12-22T12:30:00");
  const at = (note: string, amount: number, categoryId: string, date: string, hour: number): Transaction => ({
    id: note + date, type: "out", amount, note, date, categoryId, createdAt: new Date(`${date}T${String(hour).padStart(2, "0")}:00:00`).getTime(),
  });
  const days = Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 9).padStart(2, "0")}`);
  const history = days.flatMap((d) => [at("Kopi", 20_000, "makanan", d, 8), at("Nasi padang", 25_000, "makanan", d, 12), at("Bensin", 200_000, "transport", d, 18)]);

  it("menawarkan yang biasa di jam ini, dan berhenti setelah dicatat", () => {
    expect(usualNow(history, now)?.note).toBe("Nasi padang");
    expect(usualNow([...history, at("Nasi padang", 25_000, "makanan", "2026-12-22", 12)], now)?.note).not.toBe("Nasi padang");
  });

  it("tidak menawarkan yang nominalnya berubah-ubah atau tagihan", () => {
    const wild = days.map((d, i) => at("Belanja", 20_000 + i * 30_000, "belanja", d, 12));
    const rent = ["10", "11", "12"].map((m) => at("Kos", 900_000, "tagihan", `2026-${m}-05`, 12));
    expect(usualNow([...wild, ...rent], now)).toBeNull();
  });

  it("kata umum, nominal mirip, dan menyerah kalau tidak yakin", () => {
    expect(guessCategory([], { type: "out", amount: 0, note: "bensin motor" }, now)).toBe("transport");
    expect(guessCategory(history, { type: "out", amount: 210_000, note: "" }, now)).toBe("transport");
    expect(guessCategory(history.slice(0, 3), { type: "out", amount: 210_000, note: "" }, now)).toBeNull();
    expect(guessCategory([], { type: "out", amount: 5_000, note: "" }, now)).toBeNull();
  });

  it("hari kosong: kemarin dulu, kecuali sudah dikonfirmasi atau sebelum mulai mencatat", () => {
    expect(missedDay(history, [], now)).toBe("2026-12-21");
    expect(missedDay(history, ["2026-12-21"], now)).toBeNull();
    expect(missedDay([at("a", 1, "makanan", "2026-12-22", 9)], [], now)).toBeNull();
  });

  it("cek uang fisik seminggu sekali", () => {
    expect([undefined, "2026-12-20", "2026-12-15"].map((d) => cashCheckDue(d, now))).toEqual([true, false, true]);
  });
});
