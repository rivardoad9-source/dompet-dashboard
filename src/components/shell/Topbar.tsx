"use client";

import { Eye, EyeOff, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useHeroSnapshot, useScrollState } from "@/lib/hero-bus";
import { pageTitle } from "@/lib/nav";
import { actions, useStore } from "@/lib/store";
import { Button, IconButton } from "@/components/ui/Button";
import { useTransactionSheet } from "@/components/transaction/TransactionSheetProvider";
import { LogoMark } from "./Logo";
import { TOP_ACTION, TOP_ACTION_WIDE } from "./TopAction";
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
 * dijangkau dari HP.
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
        "relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full text-[13px] font-bold",
        "transition duration-200 ease-out active:scale-95",
        "bg-white text-brand",
        active && "ring-2 ring-brand",
      )}
    >
      {avatar ? (
        /* eslint-disable-next-line @next/next/no-img-element -- data URL lokal */
        <img src={avatar} alt="" className="size-full object-cover" />
      ) : (
        initialsOf(name)
      )}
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
        "dp-topbar dp-safe-top sticky top-0 z-20 border-line lg:border-b",
        "lg:bg-bg/70 lg:backdrop-blur-xl",
      )}
    >
      {/* ---- Mobile ---- */}
      <div className="mx-auto flex h-16 max-w-[600px] items-center gap-1 px-5 lg:hidden">
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div
            className={cn(
              "transition duration-300 ease-[var(--ease-out)]",
              showHero && "pointer-events-none -translate-y-3 opacity-0",
            )}
            aria-hidden={showHero || undefined}
          >
            {onHome ? (
              <span className="flex items-center gap-2.5">
                <LogoMark size={30} />
                <span className="text-[17px] font-bold tracking-tight text-ink">ZWallet</span>
              </span>
            ) : (
              <h1 className="truncate text-[17px] font-bold tracking-tight text-ink">{title}</h1>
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
        <span id={TOP_ACTION} className="contents" />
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
          <span id={TOP_ACTION_WIDE} className="contents" />
          <SearchBox />
          <PrivacyToggle />
          <Button variant="secondary" onClick={() => sheet.say()} className="ml-1">
            {tr("Tulis kalimat")}
          </Button>
          <Button onClick={() => sheet.open()}>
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
