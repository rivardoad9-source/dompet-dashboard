"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { lens } from "@/lib/glass";

export const TOP_ACTION = "zw-top-action";
export const TOP_ACTION_WIDE = "zw-top-action-wide";

const none = () => () => {};

/**
 * Satu tombol milik halaman yang tampil di topbar, di sebelah foto profil.
 * Topbar dipasang sekali untuk seluruh aplikasi, jadi halaman menitipkan
 * tombolnya lewat portal, satu untuk ponsel dan satu untuk desktop.
 */
export function TopAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  const phone = useSyncExternalStore(none, () => document.getElementById(TOP_ACTION), () => null);
  const wide = useSyncExternalStore(none, () => document.getElementById(TOP_ACTION_WIDE), () => null);
  const button = (
    <button ref={lens} type="button" className="hz-ib zg" aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
  return (
    <>
      {phone ? createPortal(button, phone) : null}
      {wide ? createPortal(button, wide) : null}
    </>
  );
}
