# Visit: prototype ZWallet (6 Des 2026)

Scope: prototype HTML ZWallet (Home, catat, detail, bagikan, History, Settings).
Verdict: arah baru lolos neighbor test lebih baik dari build lama; sisa risiko ada di eksekusi build.

Temuan dan perbaikan di prototype:
1. Splash tersembunyi masih menangkap ketukan (`[hidden]` kalah oleh `display:grid`). Diperbaiki.
2. Fokus input dihapus tanpa pengganti (3 tempat). Diganti ring `:focus-visible` dan `:focus-within`.
3. Field catatan hanya berlabel placeholder. Ditambah `aria-label`.
4. Bayangan berwarna biru (7 tempat). Diganti bayangan ink netral.
5. Ikon export terbalik dan chevron Settings mengarah ke kiri. Diperbaiki.
6. Transaksi tanpa catatan tampil "Transport / Transport". Subjudul diganti jam catat.
7. Ringkasan History membungkus ke dua baris. Jadi grid tiga kolom.

Diterima sebagai pengecualian: kaca di beberapa permukaan (permintaan pemilik, gaya iPhone glass).
Not checked: Safari iOS asli, ukuran teks terbesar, screen reader, performa (tidak diprofil).
