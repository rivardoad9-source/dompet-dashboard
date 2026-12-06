import Link from "next/link";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { tr } from "@/lib/i18n";

/**
 * Logo ZWallet: dua kartu bertumpuk di atas langit, huruf Z di kartu depan.
 * SVG sebaris — tanpa permintaan gambar, dan tajam di ukuran berapa pun.
 * `useId` membuat id gradien unik, karena logo bisa tampil dua kali di layar
 * yang sama (topbar dan sidebar).
 */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={cn("shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8cc4f5" />
          <stop offset="1" stopColor="#e3f0fc" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <rect x="12" y="15" width="34" height="23" rx="5" fill="#fff" opacity=".75" transform="rotate(-9 29 26)" />
      <rect x="17" y="24" width="34" height="23" rx="5" fill="#2f76c8" />
      <path d="M28 31h12L28 41h12" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("group inline-flex items-center gap-2.5", className)} aria-label={tr("ZWallet, ke Beranda")}>
      <LogoMark className="transition-transform duration-200 group-hover:scale-105" />
      <span className="text-[17px] font-bold tracking-tight text-ink">ZWallet</span>
    </Link>
  );
}
