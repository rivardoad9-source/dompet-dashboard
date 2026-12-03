# Pembelajaran kerja UI/UX Dompet

Catatan dari pembaruan tampilan Langit (Desember 2026). Dibaca sebelum
mengerjakan perubahan UI berikutnya.

## Cara kerja yang disetujui pemilik

1. Pahami konteks dulu: baca kode, jalankan review (skill unslop-anything),
   simpan laporannya di `.unslop-anything/visits/`.
2. Rencana dan prototype interaktif sebagai artifact, bukan penjelasan teks.
   Gerak tidak bisa dinilai dari tulisan; selalu buat demo yang bisa diketuk.
3. Build hanya setelah prototype di-acc.
4. Uji menyeluruh sebelum mengirim: typecheck, lint, build produksi, alur
   Playwright di 320–1280 px, ketiga tema, migrasi data lama, kurangi gerak,
   akun kosong, CPU diperlambat 4×.
5. Kirim hasil sebagai halaman artifact berisi video alur dan screenshot.
6. Push ke `main` (produksi Vercel) hanya setelah pemilik acc.

## Selera pemilik

- Warna utama BIRU MUDA: langit #8cc4f5 memudar ke putih dalam ±380 px,
  tekstur titik halus, kaca ala iPhone. Aksen tombol #2f76c8 (biru yang
  lebih muda membuat teks putih gagal kontras). Biru pekat (#3f6fa9) sempat
  dicoba dan ditolak karena "terlalu gelap". Tidak ada blok hitam besar.
- Bahasa Inggris bawaan, Indonesia opsional (Pengaturan > Appearance).
  Teks baru ditulis dalam bahasa Indonesia di dalam `tr("...")` lalu
  terjemahannya ditambahkan ke `src/lib/i18n-en.ts`.
- Referensi yang disukai: Imran Jakir "AI Finance Companion", layar detail
  transaksi dengan header biru dan ribuan dipudarkan (Rp 95.000).
- Font jangan terlalu besar atau terlalu tebal. Skala: 12, 13, 15, 17, 22,
  32 px; angka utama bold, bukan extrabold.
- Gerak harus "eye catching", tapi efek besar hanya di momen langka (uang
  masuk, transaksi pertama per sesi, target tercapai). Gerak harian singkat.
- Ringkas: kalimat seperti "Terpakai 11% dari plafon" di kartu saldo dianggap
  berlebihan. Pilih varian yang ringkas (kapsul, bukan kartu tren).
- Header layar yang bisa digulir harus tetap di tempat.

## Kesalahan yang sempat terjadi dan cara mencegahnya

- `h-full` pada kartu di dalam grid baru membuat kartu meregang dan
  mendorong isi lain. Setelah menyusun ulang grid, cek tinggi kartu.
- Pseudo-element latar di `body` dengan aturan `body > * { position: relative }`
  akan merusak portal `fixed`. Pakai `z-index: -1` pada pseudo-element saja.
- Navigasi yang bersembunyi saat gulir turun harus muncul lagi saat pindah
  halaman, di dasar halaman, dan saat layar penuh ditutup.
- Migrasi tema yang hanya mengubah tampilan tanpa menyimpan akan terulang
  setiap kali dibuka. Simpan sekali setelah migrasi.
- Kerja berat (simpan + render ulang) jangan jatuh di tengah animasi;
  lakukan di momen diam (saat centang), lalu baru terbangkan nominal.
- Server lama di port yang sama menyajikan build campuran. Matikan semua
  proses `next` sebelum `next start`.
- Spasi di nominal adalah ` `; normalkan sebelum membandingkan teks di tes.
- Aturan CSS dengan spesifisitas lebih tinggi bisa menimpa transform yang
  diinginkan (ikon × di tombol +). Uji keadaan, bukan hanya keberadaan elemen.

- Animasi yang lolos di prototype belum tentu jalan di aplikasi asli. Ukur
  di build sungguhan (posisi/lebar per frame), jangan hanya cek elemen ada.
  Contoh: pill navbar melompat karena callback pertama ResizeObserver
  menimpa transisinya.
- Penanda "sekali per sesi" di sessionStorage membuat animasi tidak pernah
  terlihat lagi setelah muat ulang di tab yang sama. Simpan di memori saja.
- `inline-block` di dalam blok teks menambah ruang kosong di atas elemen
  (baseline). Untuk angka besar pakai pembungkus `flex`/blok.
- Tombol HTML memusatkan isinya secara vertikal; kartu pilihan dengan tinggi
  berbeda jadi tidak sejajar. Pakai `flex flex-col justify-start`.
- Kaca putih di topbar menimpa latar tombol aktif (teks putih hilang).
  Kecualikan `[aria-current]` dari aturan kaca.
- Saat menawarkan warna, hitung kontrasnya dulu sebelum menulis angka di
  opsi. Pernah salah tulis 4,6:1 padahal 3,9:1.

## Batas yang perlu jujur disampaikan

- Safari iPhone tidak bisa dijalankan dari lingkungan cloud; efek kaca dan
  morph perlu dicek pemilik di perangkat.
- Masih ada jeda ±120 ms saat tombol simpan diketuk di CPU 4× lebih lambat.
