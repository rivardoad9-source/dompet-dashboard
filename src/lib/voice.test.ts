import { expect, it } from "vitest";
import { joinHeard } from "./voice";

const heard = (...parts: string[]) => joinHeard(parts.map((transcript) => ({ 0: { transcript } })));

it("menyambung potongan yang berbeda", () => {
  expect(heard("nasi padang 25 ribu", " gojek 14 ribu")).toBe("nasi padang 25 ribu gojek 14 ribu");
  expect(heard("", " ")).toBe("");
});

it("tidak menggandakan hasil yang dikirim ulang makin panjang", () => {
  expect(heard("nasi", "nasi padang", "nasi padang 25 ribu")).toBe("nasi padang 25 ribu");
  expect(heard("nasi padan 25", "nasi padang 25 ribu")).toBe("nasi padang 25 ribu");
  expect(heard("Nasi padang 25 ribu", "nasi padang")).toBe("Nasi padang 25 ribu");
});
