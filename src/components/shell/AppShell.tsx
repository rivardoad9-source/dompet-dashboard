"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { deliverBlob } from "@/lib/export";
import { actions, rescueCopies, useHydration, useStore } from "@/lib/store";
import { ToastProvider } from "@/components/ui/Toast";
import { TransactionSheetProvider } from "@/components/transaction/TransactionSheetProvider";
import { TransactionDetailProvider } from "@/components/transaction/TransactionDetail";
import { BottomNav } from "./BottomNav";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { toISO } from "@/lib/format";
import { tr } from "@/lib/i18n";

/**
 * One shell, two silhouettes:
 * - below `lg` a 430px mobile app with a bottom tab bar (PRD §2)
 * - from `lg` up a full admin dashboard with a fixed sidebar rail
 *
 * Tidak ada gerbang login: aplikasi langsung terbuka ke Beranda, membaca
 * localStorage lewat `useHydration()`. Sampai hidrasi selesai setiap halaman
 * menampilkan skeleton, jadi tidak ada kedipan konten kosong.
 */
/**
 * Peringatan penyimpanan gagal.
 *
 * Tanpa server, satu-satunya salinan data ada di localStorage. Kalau
 * penulisannya ditolak — kuota penuh, atau mode penyamaran — aplikasi tetap
 * terlihat normal karena datanya masih ada di memori, lalu semuanya hilang
 * begitu tab ditutup. Karena itu kegagalannya ditempel di atas layar dan tidak
 * bisa ditutup: satu-satunya jalan keluar adalah mengambil backup.
 */
function SaveFailedBanner() {
  const { saveFailed } = useStore();
  if (!saveFailed) return null;

  return (
    <div
      role="alert"
      className="dp-safe-top sticky top-0 z-30 px-4 py-2.5 text-center"
      style={{ background: "var(--danger)", color: "var(--on-danger)" }}
    >
      <p className="text-xs font-bold leading-snug">
        {tr("Perubahan terakhir TIDAK tersimpan — penyimpanan browser penuh atau diblokir.")}
      </p>
      <Link href="/pengaturan" className="text-xs font-semibold underline underline-offset-2">
        {tr("Ambil backup sekarang sebelum data hilang")}
      </Link>
    </div>
  );
}

/**
 * Ada data lama yang tidak terbaca. Salinan aslinya masih di perangkat, dan
 * hanya bisa dibuang setelah pengguna mengunduhnya.
 */
function RescueBanner() {
  const { hasRescue } = useStore();
  const [downloaded, setDownloaded] = useState(false);
  if (!hasRescue) return null;

  async function save() {
    for (const [i, raw] of rescueCopies().entries()) {
      const name = `zwallet-unread-${toISO(new Date())}-${i + 1}.json`;
      const outcome = await deliverBlob(new Blob([raw], { type: "application/json" }), name, "ZWallet");
      if (outcome === "cancelled") return;
    }
    setDownloaded(true);
  }

  return (
    <div role="alert" className="dp-safe-top relative z-30 bg-warning-soft px-4 py-3 text-ink">
      <p className="mx-auto max-w-[560px] text-[13px] leading-snug">
        <b className="font-semibold">{tr("Ada catatan yang tidak bisa dibaca.")}</b>{" "}
        {tr("Isi aslinya masih tersimpan di perangkat ini. Unduh salinannya supaya tidak hilang.")}
      </p>
      <div className="mx-auto mt-2 flex max-w-[560px] flex-wrap gap-2">
        <button type="button" onClick={save} className="h-11 rounded-[14px] bg-brand px-4 text-[13px] font-semibold text-on-brand">
          {tr("Unduh salinan")}
        </button>
        {downloaded ? (
          <button
            type="button"
            onClick={() => actions.discardRescue()}
            className="h-11 rounded-[14px] bg-surface px-4 text-[13px] font-semibold text-ink"
          >
            {tr("Sudah tersimpan, buang salinan")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Tandai bahwa animasi pembukaan sudah diputar — lihat `.dp-seen` di
 * globals.css. Penandanya hanya kelas di <html>, bukan penyimpanan: setiap kali
 * aplikasi dibuka atau dimuat ulang animasinya diputar lagi, tapi berpindah
 * tab di dalam aplikasi (yang tidak memuat ulang <html>) tidak mengulangnya.
 */
function useOpeningPlayedOnce() {
  useEffect(() => {
    const t = window.setTimeout(() => document.documentElement.classList.add("dp-seen"), 2200);
    return () => window.clearTimeout(t);
  }, []);
}

export function AppShell({ children }: { children: ReactNode }) {
  useHydration();
  useOpeningPlayedOnce();
  /*
   * Teks diterjemahkan lewat `tr()` saat render, termasuk di komponen yang
   * tidak berlangganan ke store (kapsul navigasi, label kategori). Mengganti
   * bahasa jarang terjadi, jadi cara paling andal adalah memasang ulang
   * seluruh pohon dengan `key` bahasa — semua teks pasti ikut berganti.
   */
  const { state } = useStore();
  const lang = state.settings.language;

  return (
    <ToastProvider>
      <TransactionSheetProvider>
        <TransactionDetailProvider>
          {/* Tanpa latar sendiri: latar halaman (termasuk langit di tema
              Langit) dilukis oleh <body>. */}
          <div key={lang} className="dp-no-print min-h-dvh">
            <SaveFailedBanner />
            <RescueBanner />
            <Sidebar />

            <div className="lg:pl-[264px]">
              <Topbar />
              <main
                id="konten"
                className="mx-auto w-full max-w-app px-4 pb-32 pt-4 lg:max-w-shell lg:px-8 lg:pb-12 lg:pt-6"
              >
                {children}
              </main>
            </div>

            <BottomNav />
          </div>
        </TransactionDetailProvider>
      </TransactionSheetProvider>
    </ToastProvider>
  );
}

/**
 * Kepala halaman untuk layar kecil — di desktop judulnya sudah ada di topbar,
 * jadi blok ini `lg:hidden`.
 *
 * Bentuknya menyamai kartu saldo di Beranda: menembus padding halaman, menempel
 * di bawah topbar, sudut atas siku dan sudut bawah membulat. Beranda membuka
 * dengan bidang hitam; tanpa ini keempat halaman lain membuka dengan teks di
 * atas putih, dan berpindah tab terasa seperti berpindah aplikasi.
 *
 * Karena `lg:hidden`, tidak ada satu pun kelas di sini yang perlu dibatalkan di
 * layar lebar — margin negatifnya hanya pernah bertemu `px-4 pt-4` milik `main`
 * versi mobile.
 *
 * Di tema Langit `dp-glass` mengubahnya menjadi kartu kaca biasa yang duduk
 * di atas langit (lihat `.dp-intro` di globals.css), bukan bidang yang
 * menembus tepi layar.
 *
 * `dp-panel` yang membuatnya gelap: di tema Mono kelas itu membalik token
 * permukaan dan tinta untuk seluruh subtree, jadi `text-ink` di dalamnya jadi
 * putih tanpa disebut. Di Midnight dan Glass kelas itu tidak berefek dan
 * `bg-surface` sudah gelap dengan sendirinya.
 */
export function PageIntro({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="dp-panel dp-glass dp-intro dp-rise -mx-4 -mt-4 mb-4 flex items-end justify-between gap-3 rounded-b-[28px] bg-surface px-5 pb-5 pt-5 lg:hidden">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-ink">{title}</h1>
        <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
      </div>
      {action}
    </div>
  );
}
