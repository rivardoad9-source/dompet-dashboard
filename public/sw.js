/**
 * Minimal offline shell for Dompet.
 *
 * All user data lives in localStorage, so the service worker only needs to keep
 * the app *reachable* offline — it never caches or syncs financial records.
 *
 * Bump CACHE when you ship a release so old assets get cleaned up.
 */
const CACHE = "zwallet-v5";
/* Mesin baca struk beberapa MB dan jarang berubah: disimpan terpisah supaya tidak diunduh ulang di setiap rilis. */
const OCR_CACHE = "zwallet-ocr-7.0.0";
const OFFLINE_URL = "/";
const PRECACHE = [
  "/",
  "/tagihan",
  "/riwayat",
  "/rekap",
  // Pengaturan memuat Backup & Pulihkan — justru yang paling dibutuhkan
  // saat sedang offline atau saat pengguna panik kehilangan data.
  "/pengaturan",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
];

/**
 * Simpan halaman beserta JS, CSS, dan font yang disebut di dalamnya. Tanpa
 * asetnya, halaman yang dibuka saat offline hanya cangkang yang tidak jalan.
 */
async function precache() {
  const cache = await caches.open(CACHE);
  const assets = new Set();
  await Promise.allSettled(
    PRECACHE.map(async (url) => {
      const response = await fetch(url, { cache: "no-cache" });
      if (!response.ok) return;
      const copy = response.clone();
      if ((response.headers.get("content-type") || "").includes("text/html")) {
        const html = await response.text();
        for (const [path] of html.matchAll(/\/_next\/static\/[^"'\\\s)]+/g)) assets.add(path);
      }
      await cache.put(url, copy);
    }),
  );
  // Satu berkas yang gagal tidak boleh membatalkan seluruh pemasangan.
  await Promise.allSettled([...assets].map((path) => cache.add(path)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

/* Rilis lama dibuang seluruhnya, jadi berkasnya tidak menumpuk sampai browser membuang data pengguna. */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== OCR_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations: network first, fall back to the cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Halaman galat server tidak boleh menggantikan salinan yang baik.
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit ?? caches.match(OFFLINE_URL))),
    );
    return;
  }

  /*
   * Berkas bernama isi (`/_next/static`) tidak pernah berubah: ambil dari cache.
   * Ikon dan manifest boleh berubah, jadi jaringan dulu. Selain itu (misalnya
   * data pindah halaman Next.js) tidak disentuh sama sekali: versi basi di
   * tengah rilis baru lebih berbahaya daripada gagal, dan saat offline Next.js
   * otomatis membuka halamannya lewat jalur navigasi di atas.
   */
  if (url.pathname.startsWith("/ocr/")) {
    event.respondWith(
      caches.open(OCR_CACHE).then(async (cache) => {
        const hit = await cache.match(url.pathname);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(url.pathname, response.clone());
        return response;
      }),
    );
    return;
  }
  const immutable = url.pathname.startsWith("/_next/static/");
  if (!immutable && !/^\/(icons\/|manifest\.webmanifest$|favicon)/.test(url.pathname)) return;

  const fromNetwork = () =>
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    });
  event.respondWith(
    immutable
      ? caches.match(request).then((hit) => hit ?? fromNetwork())
      : fromNetwork().catch(() => caches.match(request).then((hit) => hit ?? Response.error())),
  );
});
