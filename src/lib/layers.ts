"use client";

import { useEffect, useRef } from "react";

/**
 * Tombol back HP menutup lapisan teratas (lembar, detail, cerita), bukan
 * keluar dari aplikasi.
 *
 * Setiap lapisan yang terbuka menambah satu entri riwayat. Ditutup lewat back,
 * entrinya sudah dipakai browser. Ditutup lewat tombol, entrinya dibuang di
 * sini, tapi hanya kalau memang entri lapisan itu yang sedang aktif: pengguna
 * desktop bisa saja sudah pindah halaman selagi panel detail terbuka.
 */
interface Layer {
  id: number;
  close: () => void;
}

const stack: Layer[] = [];
let nextId = 1;
let skip = 0;
let bound = false;
let pendingBack = 0;
/** Entri yang lapisannya sudah tutup tapi masih tertimbun di bawah entri aktif. */
const buried = new Set<number>();

const activeId = () => (window.history.state as { zwLayer?: number } | null)?.zwLayer;

function onPop() {
  if (skip > 0) {
    skip--;
    dig();
    return;
  }
  const top = stack[stack.length - 1];
  if (top && activeId() !== top.id) {
    stack.pop();
    top.close();
  }
  dig();
}

/** Mundur melewati entri tertimbun, supaya pengguna tidak perlu menekan back dua kali. */
function dig() {
  const id = activeId();
  if (id === undefined || !buried.delete(id)) return;
  skip++;
  window.history.back();
}

function push(close: () => void): Layer {
  if (!bound) {
    bound = true;
    window.addEventListener("popstate", onPop);
  }
  const layer = { id: nextId++, close };
  stack.push(layer);
  const state = { ...window.history.state, zwLayer: layer.id };
  if (pendingBack) {
    // Lapisan lama baru saja ditutup di render yang sama: pakai ulang entrinya.
    window.clearTimeout(pendingBack);
    pendingBack = 0;
    window.history.replaceState(state, "");
  } else {
    window.history.pushState(state, "");
  }
  return layer;
}

function remove(layer: Layer) {
  const i = stack.indexOf(layer);
  if (i < 0) return;
  stack.splice(i, 1);
  if (activeId() !== layer.id) {
    // Dua lapisan ditutup bersamaan: entri yang di bawah dibuang setelah yang di atas.
    if ((activeId() ?? 0) > layer.id) buried.add(layer.id);
    return;
  }
  // Ditunda satu putaran: `back()` berjalan belakangan dan akan membuang entri
  // milik lapisan yang dibuka tepat setelah ini.
  pendingBack = window.setTimeout(() => {
    pendingBack = 0;
    if (activeId() !== layer.id) return;
    skip++;
    window.history.back();
  }, 0);
}

export function useBackToClose(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const layer = push(() => ref.current());
    return () => remove(layer);
  }, [open]);
}
