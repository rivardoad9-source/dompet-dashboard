import { History, LayoutGrid, PiggyBank, Settings, Wallet, type LucideIcon } from "lucide-react";
import { tr } from "./i18n";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** PRD: the bottom bar carries exactly four primary tabs. */
  primary: boolean;
}

/** Label diterjemahkan setiap kali dibaca — lihat `i18n.ts`. */
function item(href: string, label: string, icon: LucideIcon, primary: boolean): NavItem {
  return Object.defineProperty({ href, icon, primary }, "label", {
    get: () => tr(label),
    enumerable: true,
  }) as NavItem;
}

export const NAV_ITEMS: NavItem[] = [
  item("/", "Beranda", LayoutGrid, true),
  item("/anggaran", "Anggaran", Wallet, true),
  item("/tabungan", "Tabungan", PiggyBank, true),
  item("/riwayat", "Riwayat", History, true),
  item("/pengaturan", "Pengaturan", Settings, false),
];

export const PRIMARY_NAV = NAV_ITEMS.filter((i) => i.primary);

export function isActivePath(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function pageTitle(pathname: string): string {
  return NAV_ITEMS.find((i) => isActivePath(pathname, i.href))?.label ?? "Dompet";
}
