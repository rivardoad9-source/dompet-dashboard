import { expect, it } from "vitest";
import { lift, push, step, still } from "./water";

it("bergerak saat didorong, tidak pernah tumpah, lalu tenang dalam beberapa detik", () => {
  const w = still();
  expect(lift(w, 0.3, 0, 5)).toBe(0);
  let peak = 0;
  for (let i = 0; i < 60; i++) {
    push(w, i % 2 ? 400 : 90);
    step(w, 1 / 60);
    for (let x = 0; x <= 1; x += 0.1) peak = Math.max(peak, Math.abs(lift(w, x, 0, 5)));
  }
  expect(peak).toBeGreaterThan(4);
  expect(peak).toBeLessThan(12);
  let frames = 0;
  while (step(w, 1 / 60)) expect(++frames).toBeLessThan(60 * 6);
  expect(lift(w, 0.3, 0, 5)).toBe(0);
});

it("lapisan dalam lebih tenang, dan jeda frame panjang tidak membuatnya meledak", () => {
  const w = still();
  push(w, 60);
  step(w, 0.05);
  expect(Math.abs(lift({ ...w, energy: 0 }, 0, 4, 5))).toBeLessThan(Math.abs(lift({ ...w, energy: 0 }, 0, 0, 5)));
  for (let i = 0; i < 200; i++) step(w, 0.048);
  expect(Math.abs(w.tilt)).toBeLessThan(1);
});
