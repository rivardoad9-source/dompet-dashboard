import { expect, it } from "vitest";
import { categoryFromNote } from "./guess";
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
