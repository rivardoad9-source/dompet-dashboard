"use client";

import { useSyncExternalStore } from "react";

/**
 * Angka besar di kartu saldo, dibagikan ke topbar.
 *
 * Saat kartu saldo tergulir keluar layar, topbar menampilkan ringkasannya
 * supaya angka terpenting tidak hilang. Kartu saldo yang menulis (ia yang tahu
 * metrik dan bulan yang sedang dipilih), topbar hanya membaca. `visible`
 * menandai apakah kartu itu sendiri masih terlihat di layar.
 */
export interface HeroSnapshot {
  label: string;
  text: string;
  visible: boolean;
  mounted: boolean;
}

const EMPTY: HeroSnapshot = { label: "", text: "", visible: true, mounted: false };

let snapshot: HeroSnapshot = EMPTY;
const listeners = new Set<() => void>();

export function publishHero(next: Partial<HeroSnapshot>) {
  const merged = { ...snapshot, ...next };
  if (
    merged.label === snapshot.label &&
    merged.text === snapshot.text &&
    merged.visible === snapshot.visible &&
    merged.mounted === snapshot.mounted
  )
    return;
  snapshot = merged;
  listeners.forEach((l) => l());
}

export function resetHero() {
  snapshot = EMPTY;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useHeroSnapshot(): HeroSnapshot {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => EMPTY,
  );
}

/**
 * Posisi gulir sebagai sinyal sederhana: sudah menggulir lebih dari `min`
 * piksel, dan arah gulir terakhir. Dipakai topbar (jadi kaca) dan kapsul
 * navigasi (menyingkir saat menggulir turun).
 */
export interface ScrollState {
  scrolled: boolean;
  down: boolean;
}

let scrollState: ScrollState = { scrolled: false, down: false };
const scrollListeners = new Set<() => void>();
let lastY = 0;
let raf = 0;
let bound = false;

function onScroll() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const y = window.scrollY;
    const delta = y - lastY;
    let down = scrollState.down;
    if (delta > 6 && y > 80) down = true;
    else if (delta < -6 || y < 40) down = false;
    // Halaman yang lebih pendek dari layar tidak boleh menyembunyikan navigasi,
    // dan di dasar halaman tidak ada lagi yang bisa digulir turun — tanpa
    // aturan ini dock tidak akan pernah kembali di sana.
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room < 120 || y >= room - 24) down = false;
    lastY = y;
    const next = { scrolled: y > 8, down };
    if (next.scrolled !== scrollState.scrolled || next.down !== scrollState.down) {
      scrollState = next;
      scrollListeners.forEach((l) => l());
    }
  });
}

function subscribeScroll(l: () => void) {
  scrollListeners.add(l);
  if (!bound) {
    bound = true;
    lastY = window.scrollY;
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  return () => {
    scrollListeners.delete(l);
  };
}

const SERVER_SCROLL: ScrollState = { scrolled: false, down: false };

/** Munculkan lagi navigasi — dipanggil saat berpindah halaman atau menutup layar penuh. */
export function revealNav() {
  if (!scrollState.down) return;
  scrollState = { ...scrollState, down: false };
  scrollListeners.forEach((l) => l());
}

export function useScrollState(): ScrollState {
  return useSyncExternalStore(
    subscribeScroll,
    () => scrollState,
    () => SERVER_SCROLL,
  );
}
