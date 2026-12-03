"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ThemeName } from "@/lib/types";

interface Preview {
  id: ThemeName;
  label: string;
  hint: string;
  /** Warna tetap untuk pratinjau mini — bukan token, karena ketiga kartu
      harus menampilkan temanya masing-masing secara bersamaan. */
  page: string;
  sky: string;
  card: string;
  ink: string;
  pill: string;
  isDefault?: boolean;
}

const THEMES: Preview[] = [
  {
    id: "langit",
    label: "Light Blue",
    hint: "Soft sky and glass",
    page: "#ffffff",
    sky: "linear-gradient(180deg,#8cc4f5,#cfe6fb 60%,#fff)",
    card: "rgba(255,255,255,.8)",
    ink: "#0f2438",
    pill: "#2f76c8",
    isDefault: true,
  },
  {
    id: "mono",
    label: "Mono",
    hint: "Charcoal cards, lime",
    page: "#f5f5f4",
    sky: "linear-gradient(180deg,#f5f5f4,#f5f5f4)",
    card: "#212124",
    ink: "#f0f0ef",
    pill: "#c2dc70",
  },
  {
    id: "midnight",
    label: "Midnight",
    hint: "Dark indigo",
    page: "#0d1230",
    sky: "linear-gradient(180deg,#2b2470,#0d1230 70%)",
    card: "#161e45",
    ink: "#eef1ff",
    pill: "#e0a17c",
  },
];

/**
 * Pemilih tema berupa kartu pratinjau, bukan sekadar nama. Nama tema tidak
 * memberi tahu apa-apa ("Mono"?) — pratinjau mini menunjukkan langit, kartu,
 * dan warna aksennya, jadi pilihan bisa dibuat tanpa mencoba satu per satu.
 */
export function ThemePicker({
  value,
  onChange,
  labels,
}: {
  value: ThemeName;
  onChange: (theme: ThemeName) => void;
  /** Teks terjemahan: nama tema, keterangan, dan label "Default". */
  labels: { name: (id: ThemeName) => string; hint: (id: ThemeName) => string; byDefault: string; group: string };
}) {
  return (
    <div role="radiogroup" aria-label={labels.group} className="grid grid-cols-3 gap-2.5">
      {THEMES.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(t.id)}
            className={cn(
              "group relative flex cursor-pointer flex-col justify-start rounded-2xl border-2 p-1.5 text-left transition duration-200 ease-[var(--ease-out)] active:scale-[0.97]",
              active ? "border-brand" : "border-line hover:border-line-strong",
            )}
          >
            <span
              aria-hidden
              className="relative block h-20 overflow-hidden rounded-xl"
              style={{ background: t.page }}
            >
              <span className="absolute inset-x-0 top-0 h-14" style={{ background: t.sky }} />
              <span
                className="absolute inset-x-2 top-3 h-9 rounded-lg p-1.5"
                style={{ background: t.card, boxShadow: "0 4px 10px -6px rgba(0,0,0,.35)" }}
              >
                <span className="block h-1.5 w-8 rounded-full opacity-50" style={{ background: t.ink }} />
                <span className="mt-1 block h-2 w-14 rounded-full" style={{ background: t.ink }} />
              </span>
              <span className="absolute bottom-1.5 left-1/2 h-3.5 w-12 -translate-x-1/2 rounded-full" style={{ background: t.pill }} />
              {active ? (
                <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-brand text-on-brand shadow-sm">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              ) : null}
            </span>
            <span className="mt-2 block px-0.5 text-[13px] font-semibold leading-tight text-ink">
              {labels.name(t.id)}
            </span>
            <span className="mt-0.5 block px-0.5 text-xs leading-snug text-ink-muted">
              {t.isDefault ? labels.byDefault : labels.hint(t.id)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export { THEMES as THEME_PREVIEWS };
