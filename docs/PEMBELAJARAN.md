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

## ZWallet 2.0 (6 Desember 2026)

- Nama aplikasi ZWallet, logo Card (dua kartu, Z di kartu depan). Hanya satu
  tema: Langit. Mono dan Midnight dihapus, data lama dipindah otomatis
  (`UI_VERSION` 3 di `store.ts`).
- Budget dan Savings dihapus. Penggantinya Bills (deteksi tagihan rutin dari
  riwayat: catatan sama, sekali per bulan, nominal ±20%, tanggal ±4 hari),
  Recap (6 kartu cerita per bulan), dan Safe to spend (rata-rata pemasukan
  3 bulan, dibatasi cash). Semua logikanya di `src/lib/bills.ts`.
- Pemilik memakai cash dan pemasukannya tidak menentu. Angka harian harus
  mengambil yang lebih kecil antara jalur rata-rata dan jalur cash.
- Data Budget dan Savings lama tidak dihapus. Setoran Savings lama masih
  dikurangkan dari saldo, jadi kartu saldo menampilkan keterangannya.
  Jangan mengubah angka yang dilihat pengguna secara diam-diam.
- Sheet catat memakai keypad sendiri. Tanggal: Hari ini, Kemarin, atau
  pemilih tanggal asli (`showPicker`). Pemilik sempat melapor tanggal tidak
  bisa diatur; field tanggal di bawah lipatan sama dengan tidak ada.
- Saat membangun dari prototype, bandingkan hasil build dengan prototype
  layar per layar. Kesalahan sebelumnya: warna diganti, tapi kerangka
  template lama dibiarkan.
- Teks baru wajib masuk `i18n-en.ts`. Waspadai kunci yang sudah dipakai
  dengan arti lain ("Belanja" = kategori Shopping, bukan "Spent").

## Angka dan keamanan data (22 Desember 2026)

- `npm test` menjalankan tes rumus uang dan pembacaan data. `npm run build`
  menjalankannya lebih dulu, jadi rumus yang rusak tidak bisa ter-deploy.
- Safe to spend melihat 30 hari ke depan, tidak berhenti di akhir bulan. Rumus
  lama memberi Rp1.250.000 di tanggal 31 lalu Rp108.000 besoknya. Prototype
  Horizon masih memakai rumus lama; saat di-build pakai `safeToSpend()`.
- Tagihan yang sudah dilacak tidak boleh tunduk pada syarat deteksi (±20%).
- Tidak ada kategori bawaan. Catatan yang persis sama mengisi kategorinya,
  selain itu pengguna diminta memilih.
- Data yang tidak terbaca disalin ke `dompet.rescue.v1` sebelum ada yang
  menulis. Kalau salinannya gagal, penulisan dikunci.
- Menambah paket: cek `npm ci` di folder bersih. Lockfile yang lolos
  `npm install` belum tentu lolos `npm ci` (vitest 4 gagal, vitest 3 lolos).

## Horizon di aplikasi asli (22 Desember 2026)

- Gaya ada di `src/app/horizon.css`, hitungan gambarnya di `src/lib/horizon.ts`
  (tanpa DOM, punya tes), tebakan dari riwayat di `src/lib/guess.ts`.
- Kepala halaman memakai `.hz-sky`: menembus padding dan naik ke belakang
  topbar. `.hz-under` menjaga langit tetap ada saat halaman berganti.
- Warna langit ikut jam lewat `data-sky` di `<html>`, dasarnya biru muda.
- Grafik Beranda dipasang sekali oleh React, lalu atribut SVG ditulis langsung
  setiap frame. Jangan memindahkannya ke state React: akan tersendat.
- Tombol back HP menutup lapisan teratas (`useBackToClose` di `lib/layers.ts`).
  Layar penuh atau lembar baru wajib memakainya.
- Efek fokus di `Sheet` memakai ref untuk `onClose`. Kalau fungsinya jadi
  dependensi, fokus kolom catatan direbut di setiap ketukan.
- `backdrop-filter: none` bisa hilang saat CSS diperkecil. Pasang filter hanya
  di keadaan yang membutuhkannya, bukan dipasang lalu dibatalkan.
- `src/lib/i18n.test.ts` gagal kalau ada teks tanpa terjemahan Inggris.
- "Uangnya ke mana" di Beranda: lapisan air (`Ground.tsx`), hitungannya di
  `src/lib/strata.ts`, gerak airnya di `src/lib/water.ts`. Pemilik suka gerak
  yang merespons gulir: halus, dibatasi, lalu berhenti sepenuhnya.

## Lumi dan catat dengan kalimat (24 Desember 2026)

- Maskotnya lumba-lumba, hanya di tombol catat dan layar catat kalimat. Pemilik
  tidak mau maskot di grafik, dan menolak fitur tarik ke bawah serta Insights.
- Gambar yang digeser naik turun terasa kaku. Lumi digambar ulang di atas
  tulang punggung setiap frame (`src/components/lumi/rig.ts`). Suasana hati
  dicampur dengan bobot, tidak pernah diganti mendadak. Loopnya berhenti saat
  layar diam supaya tidak menghabiskan baterai.
- Pembaca kalimat ada di `src/lib/say.ts` (tanpa jaringan, punya tes). Kasus
  baru ditambahkan ke tesnya dulu. Kategori yang tidak diketahui dibiarkan
  kosong dan diminta, tidak diisi "Lainnya" diam-diam.
- Suara memakai pengenal bawaan browser (`src/lib/voice.ts`). Suaranya diolah
  server Google atau Apple, jadi ada pemberitahuan sebelum pemakaian pertama.
  Perilakunya beda di tiap ponsel: setiap sesi punya penjaga waktu supaya layar
  tidak macet, dan bahasa bicara dipilih terpisah dari bahasa aplikasi.
- Foto struk dibaca di perangkat dengan Tesseract dari domain sendiri
  (`scripts/copy-ocr.mjs` menyalinnya saat build, folder `public/ocr` tidak
  masuk git). Alurnya: `receipt-image.ts` memotong ke kertas, meluruskan, dan
  menghapus bayangan; `receipt-scan.ts` menjalankan mesin; `receipt.ts` mencari
  total. Mode halamannya harus SINGLE_BLOCK, selain itu kolom harga terbuang.
- Total struk hanya disebut cocok kalau ada bukti kedua di struk yang sama.
  Lebih baik ragu daripada yakin tapi salah. Potongan foto totalnya selalu
  ditunjukkan. Angka akurasi yang ada berasal dari struk tiruan, belum struk asli.
- Kelas CSS biasa mengalahkan utilitas Tailwind (yang ada di dalam layer).
  Kelas area aman pernah menghapus jarak bawah notifikasi, jadi menutupi
  navigasi. Tulis `env(safe-area-inset-bottom)` langsung di utilitasnya.
- Efek React bisa berjalan setelah `load`. Service worker tidak pernah terdaftar
  karena menunggu event itu. Uji offline di browser sungguhan setiap rilis, dan
  naikkan `CACHE` di `public/sw.js` kalau isinya berubah.
- Jalankan `npm audit --omit=dev` sebelum rilis.
- Batal harus benar-benar membatalkan. Ucapan pernah tetap tertinggal setelah X
  dan muncul lagi sebagai draf setelah back. Sekarang: X atau back saat merekam
  mengembalikan kalimat sebelum bicara, back dari hasil kembali ke kalimat, dan
  menutup layar membuang isinya dengan pilihan Urungkan.
- Tombol yang hilang terasa seperti bug. Mikrofon tidak lagi disembunyikan saat
  browser tidak mendukung suara: tombolnya tetap di tempat yang sama dan
  ketukannya menjelaskan apa yang harus dilakukan.

## Tombol kaca, menu Lumi, dan simulasi 20 orang (25 Desember 2026)

- Tombol kaca: kelas `zg` (`src/app/glass.css`), perilakunya di
  `src/lib/glass.ts`. Pembiasan hanya di Chromium, mulai 700 ms setelah tombol
  dipasang (kalau tidak, animasi buka detail tersendat), dan mati sendiri kalau
  gulirnya lambat. Di atas putih kaca butuh sedikit warna.
- Layar Lumi dibuka dengan tiga pilihan: struk, ucapkan, ketik. Pemilik tidak mau
  keyboard muncul sendiri. Keyboard hanya boleh muncul setelah "Ketik" atau
  "Ubah kalimat" (`wantKeys`), tidak saat kembali dari langkah lain.
- Lumi dipasang sekali untuk semua langkah dan meluncur (`useGlide`). Lumi di
  tombol + berhenti digambar selama layar itu terbuka.
- Menahan tombol lalu melepas jari di atas layar yang baru muncul ikut menekan
  tombol di bawah jari. `swallowRelease` membuang ketukan itu.
- Pertanyaan "Ada Rp X di dompetmu?" dihapus dari Beranda karena mengganggu.
  Hitung uang tetap ada di Pengaturan dan di balik ikon (?).
- Simulasi 20 orang dengan kalimat masing-masing menemukan yang tidak terlihat
  dari tes fitur: uang masuk tercatat keluar, "2x35rb", "sejuta dua ratus",
  "tadi malam", dan tagihan baru yang langsung "telat". Ukur pembaca kalimat
  dengan kalimat yang belum pernah dilihat, bukan yang dipakai saat memperbaiki.
- Fitur jatah harian (Safe to spend) dihapus atas permintaan pemilik: angkanya
  sering nol dan tidak membantu untuk pemasukan yang tidak menentu.

## Keamanan (25 Desember 2026)

- Isi backup adalah masukan asing. Semua yang masuk, termasuk Urungkan, lewat
  `reconcile` di `store.ts`. Isian pengaturan baru wajib ditambahkan di
  `reconcileSettings`, kalau tidak nilainya hilang saat aplikasi dibuka lagi.
- Foto profil hanya boleh `data:image/...` yang tertanam, bukan alamat internet.
- Header keamanan ada di `next.config.ts`. Layanan dari domain lain (font,
  analitik, API) akan ditolak sampai domainnya ditambahkan ke `csp`.
- `global-error.tsx` adalah jalan terakhir mengambil catatan kalau aplikasi mati.
  Jangan membuatnya bergantung pada komponen atau gaya aplikasi.

## Kelancaran (26 Desember 2026)

- Pemilik merasa aplikasinya berat. `requestAnimationFrame` tidak menangkapnya:
  ukur beban proses GPU, dan matikan efek satu per satu untuk mencari sebabnya.
  Pastikan juga halamannya sungguh tergulir saat diukur.
- Apa pun yang bergerak di atas atau di bawah bidang buram memaksa buramnya
  dihitung ulang. Lumi di tombol + karena itu 30 gambar sedetik, diam saat
  halaman digulir, dan berhenti setelah 8 detik tanpa sentuhan.
- Buram selebar layar tidak dipakai lagi: tidak di kepala yang menempel, tidak di
  belakang layar Lumi (tanpa buram bebannya 20 kali lebih ringan).
- Lapisan air dilukis hanya sampai permukaan lapisan berikutnya, dan ukuran
  kotaknya tidak dibaca di setiap frame.
- Audit menyeluruh yang berguna: buka semua layar dan lembar otomatis di 320, 360,
  dan huruf 130% dalam dua bahasa, uji data 6.000 catatan, dan lompat ke tahun
  baru. Kategori dari nominal yang mirip tidak dipakai kalau namanya ada tapi
  tidak dikenal: ditanyakan saja.
