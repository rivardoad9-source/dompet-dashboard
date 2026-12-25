import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

/*
 * Semua yang dibutuhkan aplikasi berasal dari domainnya sendiri, jadi selain
 * itu ditolak. `unsafe-inline` tetap perlu: halamannya statis dan Next.js
 * menaruh datanya sebagai skrip di dalam halaman. Yang ditutup adalah skrip
 * dari luar, dan pengiriman data ke luar lewat koneksi, gambar, atau formulir.
 * `wasm-unsafe-eval`, `blob:`, dan `data:` dipakai pembaca struk dan foto.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' data: blob:${dev ? " ws:" : ""}`,
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          // Mikrofon untuk mencatat dengan suara. Kamera struk lewat pemilih berkas, jadi tidak perlu izin.
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
