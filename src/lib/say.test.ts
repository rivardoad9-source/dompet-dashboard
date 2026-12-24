import { describe, expect, it } from "vitest";
import { amountSpans, parseSaid } from "./say";
import type { Transaction } from "./types";

const TODAY = "2026-12-24";
const now = new Date("2026-12-24T12:00:00");
const read = (s: string, history: Transaction[] = []) => parseSaid(s, TODAY, history, now);
const brief = (s: string) => read(s).map((r) => [r.note, r.amount]);

describe("membaca kalimat", () => {
  it.each([
    ["nasi padang 25 ribu, gojek 14rb, kopi 18k", [["Nasi padang", 25_000], ["Gojek", 14_000], ["Kopi", 18_000]]],
    ["beli pulsa Rp 50.000 dan parkir 2.000", [["Pulsa", 50_000], ["Parkir", 2_000]]],
    ["lunch 45 and taxi 30k", [["Lunch", 45_000], ["Taxi", 30_000]]],
    ["25rb nasi goreng, 10rb es teh", [["Nasi goreng", 25_000], ["Es teh", 10_000]]],
    ["kopi 18k gojek 14k", [["Kopi", 18_000], ["Gojek", 14_000]]],
    ["kopi 2 gelas 36 ribu", [["Kopi 2 gelas", 36_000]]],
    ["makan jam 7 di warteg 20rb", [["Makan jam 7 di warteg", 20_000]]],
    ["nasi dan ayam 25rb", [["Nasi dan ayam", 25_000]]],
    ["beli kopi 18rb di kantin", [["Kopi di kantin", 18_000]]],
    ["bensin 50rb\nparkir 2rb", [["Bensin", 50_000], ["Parkir", 2_000]]],
    ["laptop 1 juta 500 ribu", [["Laptop", 1_500_000]]],
    ["laptop 7,5jt", [["Laptop", 7_500_000]]],
    ["makan siang dua puluh lima ribu, kos seratus lima puluh ribu", [["Makan siang", 25_000], ["Kos", 150_000]]],
    ["parkir seribu", [["Parkir", 1_000]]],
    // Bentuk yang biasa keluar dari pengenal suara: tanpa koma, dengan "Rp" menempel.
    ["nasi padang Rp25.000 gojek Rp14.000 kopi Rp18.000", [["Nasi padang", 25_000], ["Gojek", 14_000], ["Kopi", 18_000]]],
    ["nasi padang 25 ribu rupiah gojek 14 ribu rupiah", [["Nasi padang", 25_000], ["Gojek", 14_000]]],
    ["lunch 25,000 coffee IDR 18,000", [["Lunch", 25_000], ["Coffee", 18_000]]],
    ["permen 500 perak", [["Permen", 500]]],
    ["laptop satu setengah juta, kursi setengah juta", [["Laptop", 1_500_000], ["Kursi", 500_000]]],
    ["parkir goceng, bakso ceban", [["Parkir", 5_000], ["Bakso", 10_000]]],
    ["25rb", [["", 25_000]]],
    ["vitamin B12 60rb", [["Vitamin B12", 60_000]]],
    ["beras 5kg 72.000", [["Beras 5kg", 72_000]]],
  ])("%s", (s, want) => {
    expect(brief(s as string)).toEqual(want);
  });

  it("tanpa nominal tidak menghasilkan apa pun", () => {
    for (const s of ["", "halo apa kabar", "kopi", "0", "2 gelas", ",,,", "rp"]) expect(read(s)).toEqual([]);
  });

  it("hari yang disebut", () => {
    const dates = (s: string) => read(s).map((r) => r.date.slice(8));
    expect(dates("kemarin bensin 50rb, makan 32 ribu")).toEqual(["23", "23"]);
    expect(dates("kopi 18k kemarin, gojek 14k")).toEqual(["23", "24"]);
    expect(dates("kemarin kopi 18k, hari ini gojek 14k")).toEqual(["23", "24"]);
    expect(dates("2 hari lalu bensin 50rb")).toEqual(["22"]);
    expect(dates("bensin 50rb 3 hari yang lalu")).toEqual(["21"]);
    expect(brief("2 hari lalu bensin 50rb")).toEqual([["Bensin", 50_000]]);
  });

  it("uang masuk dan kategorinya", () => {
    expect(read("dapet bonus 1,5 juta")[0]).toMatchObject({ type: "in", amount: 1_500_000, note: "Bonus", categoryId: "bonus" });
    expect(read("gajian 4,5jt")[0]).toMatchObject({ type: "in", categoryId: "gaji" });
    expect(read("bayar gaji art 500rb")[0]).toMatchObject({ type: "out" });
  });

  it("kategori dari riwayat dan kata umum, kosong kalau tidak tahu", () => {
    const past: Transaction = { id: "1", type: "out", amount: 1, note: "Gojek", date: "2026-11-01", categoryId: "hiburan", createdAt: 0 };
    expect(read("gojek 14rb", [past])[0].categoryId).toBe("hiburan");
    expect(read("gojek 14rb")[0].categoryId).toBe("transport");
    expect(read("xyzzy 14rb")[0].categoryId).toBe("");
  });

  it("nominal besar dibatasi dan selalu bilangan bulat", () => {
    for (const s of ["a 999999999999999999", "a 9999999 juta", "a 1,234567 juta"]) {
      const [r] = read(s);
      expect(Number.isSafeInteger(r.amount)).toBe(true);
      expect(r.amount).toBeLessThanOrEqual(999_999_999_999);
    }
  });

  it("sorotan selalu menunjuk potongan yang benar", () => {
    const s = "nasi 25 ribu, gojek Rp 14.000";
    expect(amountSpans(s).map((a) => s.slice(a.start, a.end))).toEqual(["25 ribu", "Rp 14.000"]);
  });

  it("tahan terhadap masukan acak", () => {
    const bits = ["12", "k", "rb", ",", ".", "juta", " ", "kopi", "dan", "kemarin", "rp", "\n", "2 hari lalu", "dua", "puluh", "ribu", "😀", "-"];
    let seed = 7;
    for (let n = 0; n < 4000; n++) {
      let s = "";
      for (let i = 0; i < 9; i++) s += bits[(seed = (seed * 16807) % 2147483647) % bits.length] + (seed % 3 ? " " : "");
      for (const r of read(s)) {
        expect(r.amount).toBeGreaterThan(0);
        expect(r.date <= TODAY).toBe(true);
      }
    }
  });
});
