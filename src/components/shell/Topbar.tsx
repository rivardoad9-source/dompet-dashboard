"use client";

import {
  Eye,
  EyeOff,
  Contrast,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useHeroSnapshot, useScrollState } from "@/lib/hero-bus";
import { pageTitle } from "@/lib/nav";
import { actions, useStore } from "@/lib/store";
import type { ThemeName } from "@/lib/types";
import { Button, IconButton } from "@/components/ui/Button";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { Logo } from "./Logo";
import { tr } from "@/lib/i18n";

/**
 * Time-of-day greeting. Pages are statically prerendered, so the server has no
 * idea what o'clock it is for the visitor — we render a neutral tr("Halo") until
 * the store hydrates, then swap in the real greeting.
 */
function greeting(hydrated: boolean): string {
  if (!hydrated) return tr("Halo");
  const h = new Date().getHours();
  if (h < 11) return tr("Selamat pagi");
  if (h < 15) return tr("Selamat siang");
  if (h < 19) return tr("Selamat sore");
  return tr("Selamat malam");
}

/**
 * Tombol tema berputar melewati ketiga tema.
 *
 * Tabelnya di sini, bukan tersebar di dalam JSX, supaya menambah tema keempat
 * cukup menambah satu entri — ikon dan labelnya ikut sendiri.
 */
const THEME_CYCLE: Array<{ id: ThemeName; next: ThemeName; icon: LucideIcon; label: string }> = [
  { id: "langit", next: "mono", icon: Contrast, label: tr("Ganti ke tema Mono") },
  { id: "mono", next: "midnight", icon: Moon, label: tr("Ganti ke tema Midnight") },
  { id: "midnight", next: "langit", icon: Sun, label: tr("Ganti ke tema Langit") },
];

export function ThemeToggle({ className }: { className?: string }) {
  const { state } = useStore();
  const step = THEME_CYCLE.find((t) => t.id === state.settings.theme) ?? THEME_CYCLE[0];
  const Icon = step.icon;

  return (
    <IconButton
      label={step.label}
      className={className}
      onClick={() => actions.setSettings({ theme: step.next })}
    >
      <Icon className="size-[18px]" />
    </IconButton>
  );
}

export function PrivacyToggle({ className }: { className?: string }) {
  const { state } = useStore();
  const on = state.settings.privacy;
  return (
    <IconButton
      label={on ? tr("Tampilkan nominal") : tr("Sembunyikan nominal")}
      className={className}
      onClick={() => actions.setSettings({ privacy: !on })}
    >
      {on ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
    </IconButton>
  );
}

function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState("");

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        router.push(q.trim() ? `/riwayat?q=${encodeURIComponent(q.trim())}` : "/riwayat");
      }}
      className="relative hidden xl:block"
    >
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={tr("Cari transaksi…")}
        aria-label={tr("Cari transaksi")}
        className="h-10 w-64 rounded-xl border border-line bg-surface-2 pl-10 pr-3 text-sm text-ink placeholder:text-ink-faint transition-colors duration-200 hover:border-line-strong focus:border-brand focus:bg-surface focus:outline-none"
      />
    </form>
  );
}

function initialsOf(name: string) {
  return name.trim().slice(0, 2).toUpperCase() || "DP";
}

/**
 * Foto profil kalau ada, inisial kalau tidak.
 *
 * `<img>` biasa, bukan `next/image`: sumbernya data URL dari localStorage, jadi
 * tidak ada yang bisa dioptimalkan di sisi server dan pengoptimalnya justru
 * akan menolak skema `data:`.
 */
function AvatarFace({ name, avatar, className }: { name: string; avatar: string; className?: string }) {
  if (avatar) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element -- data URL lokal, bukan aset yang bisa dioptimalkan */
      <img
        src={avatar}
        alt=""
        className={cn("shrink-0 rounded-xl object-cover", className)}
      />
    );
  }
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-xl bg-brand-soft text-xs font-bold text-brand",
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

function Avatar({ name, avatar }: { name: string; avatar: string }) {
  return (
    <Link
      href="/pengaturan"
      className="flex items-center gap-2.5 rounded-xl p-1 pr-2 transition-colors duration-200 hover:bg-surface-2"
      aria-label={tr("Buka pengaturan")}
    >
      <AvatarFace name={name} avatar={avatar} className="size-9" />
      <span className="hidden text-left leading-tight 2xl:block">
        <span className="block text-xs font-bold text-ink">{name}</span>
        <span className="block text-xs text-ink-faint">{tr("Akun lokal")}</span>
      </span>
    </Link>
  );
}

/**
 * Satu-satunya jalan ke Pengaturan di ponsel.
 *
 * Bottom nav dikunci empat tab sesuai PRD, dan Pengaturan bukan salah satunya —
 * tanpa tombol ini, backup, restore, dan ganti nama sama sekali tidak bisa
 * dijangkau dari HP. Ikon gerigi kecil di pojok membedakannya dari avatar biasa,
 * supaya jelas ini pintu ke pengaturan dan bukan sekadar penanda profil.
 */
function MobileProfileButton({
  name,
  avatar,
  active,
}: {
  name: string;
  avatar: string;
  active: boolean;
}) {
  return (
    <Link
      href="/pengaturan"
      aria-label={tr("Buka pengaturan, backup, dan ekspor data")}
      aria-current={active ? "page" : undefined}
      className={cn(
        // 44px: batas minimum target sentuh yang nyaman untuk ibu jari.
        "dp-tb-btn relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl text-xs font-bold",
        "transition duration-200 ease-out active:scale-95",
        avatar
          ? "bg-surface-2"
          : active
            ? "bg-brand text-on-brand"
            : "bg-brand-soft text-brand hover:bg-brand-tint",
      )}
    >
      {avatar ? (
        /* eslint-disable-next-line @next/next/no-img-element -- data URL lokal */
        <img src={avatar} alt="" className="size-full object-cover" />
      ) : (
        initialsOf(name)
      )}
      <span
        aria-hidden
        className={cn(
          "absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full border-2 border-bg",
          active ? "bg-on-brand text-brand" : "bg-brand text-on-brand",
        )}
      >
        <Settings className="size-2.5" />
      </span>
    </Link>
  );
}

export function Topbar() {
  const pathname = usePathname();
  const { state, hydrated } = useStore();
  const sheet = useTransactionSheet();
  const title = pageTitle(pathname);
  const onHome = pathname === "/";
  const { scrolled } = useScrollState();
  const hero = useHeroSnapshot();
  /* Ringkasan saldo menggantikan sapaan begitu kartu saldo keluar layar. */
  const showHero = onHome && hero.mounted && !hero.visible;

  return (
    /*
     * `data-solid` dipakai tema Langit: di puncak halaman topbar transparan di
     * atas langit biru dengan teks putih, dan begitu halaman digulir ia jadi
     * kaca putih dengan teks gelap. Tema lain mengabaikan atribut ini dan
     * memakai latar `bg` seperti biasa.
     */
    <header
      data-solid={scrolled || undefined}
      className={cn(
        "dp-topbar dp-safe-top sticky top-0 z-20 border-b border-line",
        "bg-bg/85 backdrop-blur-xl supports-[backdrop-filter]:bg-bg/70",
      )}
    >
      {/* ---- Mobile ---- */}
      <div className="mx-auto flex h-16 max-w-app items-center gap-2 px-4 lg:hidden">
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div
            className={cn(
              "transition duration-300 ease-[var(--ease-out)]",
              showHero && "pointer-events-none -translate-y-3 opacity-0",
            )}
            aria-hidden={showHero || undefined}
          >
            {onHome ? (
              <>
                <p className="truncate text-xs font-semibold text-ink-muted">{greeting(hydrated)},</p>
                <p className="truncate text-[17px] font-bold leading-tight tracking-tight text-ink">
                  {state.settings.name}
                </p>
              </>
            ) : (
              <Logo />
            )}
          </div>
          {onHome ? (
            <div
              aria-hidden={!showHero || undefined}
              className={cn(
                "absolute inset-0 flex flex-col justify-center transition duration-300 ease-[var(--ease-out)]",
                showHero ? "opacity-100" : "pointer-events-none translate-y-3 opacity-0",
              )}
            >
              <p className="truncate text-xs font-semibold text-ink-muted">{hero.label}</p>
              <p className="truncate text-[17px] font-bold leading-tight tracking-tight text-ink tabular-nums">
                {hero.text}
              </p>
            </div>
          ) : null}
        </div>
        {/* Di Beranda tombol mata ada di kartu saldo, tepat di sebelah angkanya. */}
        {onHome ? null : <PrivacyToggle className="dp-tb-btn" />}
        <ThemeToggle className="dp-tb-btn" />
        <MobileProfileButton
          name={state.settings.name}
          avatar={state.settings.avatar}
          active={pathname === "/pengaturan"}
        />
      </div>

      {/* ---- Desktop ---- */}
      <div className="mx-auto hidden h-[72px] max-w-shell items-center gap-3 px-8 lg:flex">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold tracking-tight text-ink">{title}</h1>
          <p className="truncate text-xs text-ink-muted">
            {onHome ? `${greeting(hydrated)}, ${state.settings.name}` : tr("Kelola keuangan pribadimu")}
          </p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <SearchBox />
          <PrivacyToggle />
          <ThemeToggle />
          <Button onClick={() => sheet.open()} className="ml-1">
            <Plus className="size-4" />
            {tr("Catat Transaksi")}
          </Button>
          <span aria-hidden className="mx-1 h-8 w-px bg-line" />
          <Avatar name={state.settings.name} avatar={state.settings.avatar} />
        </div>
      </div>
    </header>
  );
}
