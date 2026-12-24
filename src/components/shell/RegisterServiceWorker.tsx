"use client";

import { useEffect } from "react";

/**
 * Mendaftarkan cache offline, hanya di produksi — di dev, service worker yang
 * basi berkelahi dengan hot reload.
 *
 * Sekaligus menangani pembaruan. Aplikasi yang sudah dipasang ke layar utama
 * bisa berhari-hari tidak pernah dimuat ulang penuh, jadi tanpa penanganan ini
 * perbaikan yang sudah kamu deploy tidak akan pernah sampai ke penggunanya.
 * Alurnya: periksa versi baru saat aplikasi dibuka dan setiap kali kembali dari
 * latar belakang, lalu muat ulang begitu service worker baru mengambil alih.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    let reloading = false;

    /*
     * `controllerchange` menyala saat service worker baru mengambil alih.
     * Muat ulang sekali supaya JS dan CSS yang sedang berjalan ikut versi baru
     * — tanpa ini pengguna melihat cangkang lama sampai menutup aplikasinya.
     * Penjaga `reloading` mencegah putaran muat ulang tanpa henti.
     *
     * Pemasangan pertama juga menyalakan event ini, padahal halamannya sudah
     * versi terbaru: tidak perlu dimuat ulang. Dan selama ada lembar terbuka,
     * muat ulang ditunda supaya isian pengguna tidak hilang.
     */
    let controlled = Boolean(navigator.serviceWorker.controller);
    let waiting = 0;
    const reload = () => {
      if (document.querySelector('[role="dialog"]')) waiting = window.setTimeout(reload, 3000);
      else window.location.reload();
    };
    const onControllerChange = () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      if (reloading) return;
      reloading = true;
      reload();
    };

    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        registration?.update().catch(() => {
          // Sedang offline. Pemeriksaan berikutnya akan mencoba lagi.
        });
      }
    };

    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          registration = reg;
          // Aplikasi yang dipasang ke layar utama sering dibuka tanpa memuat
          // ulang halaman, jadi periksa juga tiap kali kembali dari latar.
          document.addEventListener("visibilitychange", checkForUpdate);
        })
        .catch(() => {
          // Dukungan offline itu bonus; aplikasi tetap jalan tanpanya.
        });
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    // Efek ini sering baru berjalan setelah `load` lewat. Menunggu event yang
    // sudah lewat berarti mode offline tidak pernah aktif.
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad);

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      window.clearTimeout(waiting);
      window.removeEventListener("load", onLoad);
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, []);

  return null;
}
