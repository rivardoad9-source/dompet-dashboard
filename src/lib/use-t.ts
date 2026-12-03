"use client";

import { useCallback } from "react";
import { translate, type Vars } from "./i18n";
import { useStore } from "./store";

/**
 * Fungsi terjemahan untuk komponen. Berlangganan ke store, jadi mengganti
 * bahasa di Pengaturan langsung merender ulang semua teks.
 */
export function useT() {
  const { state } = useStore();
  const lang = state.settings.language;
  return useCallback((text: string, vars?: Vars) => translate(lang, text, vars), [lang]);
}
