import { describe, expect, it } from "vitest";
import { dateIn, kindOfShop, moneyIn, readReceipt, rowsOf, type OcrWord } from "./receipt";

const TODAY = "2026-12-24";
const read = (...text: string[]) => readReceipt(text.map((t) => ({ text: t, confidence: 90 })), TODAY);

describe("nominal", () => {
  it.each([
    ["TOTAL : 127,000", [127_000]],
    ["Total Rp. 93.500", [93_500]],
    ["Rp185.000,00", [185_000]],
    ["127, 000", [127_000]],
    ["l27.OOO", [127_000]],
    ["DISKON -25.000", []],
    ["PB1 10%", []],
    ["Telp 022-1234567", []],
    ["16:42 2.1.18", []],
    ["240 .900", [240_900]],
    ["Jumlah 34000", [34_000]],
    ["Tahun 2026", []],
  ])("%s", (s, want) => expect(moneyIn(s)).toEqual(want));
});

describe("total", () => {
  it("bukan tunai, kembalian, subtotal, diskon, atau jumlah barang", () => {
    expect(read("Toko A", "Gula 15.000", "Kopi 12.000", "Subtotal 27.000", "Total Item 2", "Total Diskon 2.000", "TOTAL BAYAR 25.000", "TUNAI 50.000", "KEMBALI 25.000")).toMatchObject({ total: 25_000, sure: true });
  });
  it("huruf yang salah baca", () => {
    expect(read("Gula 15.000", "T0TAI 15.000").total).toBe(15_000);
  });
  it("nominal di baris bawahnya", () => {
    expect(read("TOTAL", "62.000", "GoPay 62.000")).toMatchObject({ total: 62_000, sure: true, line: 1 });
  });
  it("tidak yakin tanpa bukti kedua, atau kalau ekornya aneh", () => {
    expect(read("Kopi 22.000", "TOTAL 28.000").sure).toBe(false);
    expect(read("TOTAL 48.709", "QRIS 48.709").sure).toBe(false);
  });
  it("dihitung dari tunai dan kembalian kalau kata total tidak terbaca", () => {
    expect(read("Kopi 22.000", "TUNAI 50.000", "KEMBALI 28.000")).toMatchObject({ total: 22_000, sure: false });
  });
  it("tidak ada angka berarti tidak ada total", () => {
    expect(read("halo", "apa kabar").total).toBeNull();
    expect(readReceipt([], TODAY)).toEqual({ total: null, sure: false, line: null, date: null, shop: "" });
  });
});

it("tanggal: beberapa bentuk, bukan masa depan atau terlalu lama", () => {
  expect(["18/12/2026 19:20", "20.12.26-16:42", "22 Des 2026", "2026-12-01", "31/12/2026", "31/02/2026", "18/12/2020", "0812-3456-7890"].map((s) => dateIn(s, TODAY))).toEqual([
    "2026-12-18", "2026-12-20", "2026-12-22", "2026-12-01", null, null, null, null,
  ]);
});

it("nama toko dan jenisnya", () => {
  expect(read("=====", "WARUNG BU TINI", "Jl. Dago 88").shop).toBe("Warung Bu Tini");
  expect(read("SPBU 34.40112").shop).toBe("SPBU");
  expect(["Warung Bu Tini", "Indomaret", "Apotek Sehat", "SPBU", "Xyz"].map(kindOfShop)).toEqual(["makanan", "belanja", "kesehatan", "transport", ""]);
});

it("menyambung kolom harga ke barisnya, juga saat struk miring", () => {
  const word = (text: string, x: number, y: number): OcrWord => ({ text, confidence: 90, x0: x, x1: x + text.length * 12, y0: y + x * 0.05, y1: y + x * 0.05 + 20 });
  const rows = rowsOf([word("72.000", 500, 0), word("29.000", 500, 30), word("101.000", 500, 60), word("Beras", 0, 0), word("Telur", 0, 30), word("TOTAL", 0, 60)]);
  expect(rows.map((r) => r.text)).toEqual(["Beras 72.000", "Telur 29.000", "TOTAL 101.000"]);
  expect(rowsOf([])).toEqual([]);
});
