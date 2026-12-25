export type TxType = "in" | "out";

export type ThemeName = "langit" | "mono" | "midnight";

/** Angka besar yang disorot di kartu utama Beranda. Tabelnya di `hero-metrics.ts`. */
export type HeroMetric = "saldo" | "keluar" | "masuk" | "sisa";

/**
 * Grafik yang tampil di kartu tengah Beranda.
 *
 * `laju` menjawab "apakah saya belanja terlalu cepat bulan ini";
 * `banding` menjawab "apakah bulan ini lebih boros dari biasanya";
 * `kalender` menjawab "hari apa saja saya mengeluarkan uang, dan berapa".
 */
export type HomeChart = "laju" | "banding" | "kalender";

export interface Transaction {
  id: string;
  type: TxType;
  /** Always a positive number. `type` carries the direction. */
  amount: number;
  categoryId: string;
  note: string;
  /** ISO date, `YYYY-MM-DD`. */
  date: string;
  createdAt: number;
  /** Uang yang sudah ada saat mulai memakai aplikasi. Menambah saldo, bukan pemasukan. */
  opening?: boolean;
  /** Selisih dari hitung uang fisik. Tidak pernah dianggap tagihan atau kebiasaan. */
  adjust?: boolean;
}

/** Monthly spending ceiling ("plafon") for one expense category. */
export interface Budget {
  categoryId: string;
  limit: number;
}

export interface Deposit {
  id: string;
  amount: number;
  date: string;
  note: string;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  /** ISO date the goal should be reached by. Empty string = no deadline. */
  deadline: string;
  colorVar: string;
  deposits: Deposit[];
}

export interface Settings {
  name: string;
  theme: ThemeName;
  /** Hide every rupiah figure behind a mask — handy for demos and screenshots. */
  privacy: boolean;
  /** Which figure headlines the balance card on the home page. */
  heroMetric: HeroMetric;
  /** Which chart sits in the middle card on the home page. */
  homeChart: HomeChart;
  /**
   * Foto profil sebagai data URL, atau string kosong kalau memakai inisial.
   *
   * Disimpan langsung di dalam state karena ikut berpindah lewat backup JSON —
   * gambarnya diperkecil dulu saat dipilih (lihat `readAvatarFile`) supaya
   * tidak menghabiskan kuota localStorage.
   */
  avatar: string;
  /**
   * Versi tampilan yang terakhir diterapkan ke data ini. Versi 2 memperkenalkan
   * tema Langit sebagai default; data yang lebih lama dipindahkan sekali saja
   * (lihat `migrateTheme`), setelah itu pilihan pengguna dihormati.
   */
  uiVersion?: number;
  /** Bahasa antarmuka. Inggris bawaan; data lama tanpa field ini ikut Inggris. */
  language: "en" | "id";
  /** Perkiraan pemasukan sebulan dari pengguna baru, dipakai sampai ada riwayat. */
  incomeGuess?: number;
  /** Tanggal terakhir uang fisik dicocokkan dengan saldo, `YYYY-MM-DD`. */
  cashCheckedAt?: string;
  /** Hari yang dikonfirmasi tanpa belanja, supaya tidak ditanyakan lagi. */
  noSpendDays?: string[];
  /** Bahasa yang diucapkan. Terisi berarti pemberitahuan soal suara sudah disetujui. */
  voice?: "id" | "en";
}

/** Tagihan yang ditambahkan sendiri, bukan hasil deteksi dari riwayat. */
export interface ManualBill {
  /** Nama dalam huruf kecil — kunci yang sama dipakai untuk mencocokkan transaksi. */
  key: string;
  name: string;
  categoryId: string;
  amount: number;
  /** Tanggal jatuh tempo setiap bulan, 1–31. */
  day: number;
  /** Bulan pertama yang ditagih, `YYYY-MM`. Diisi kalau tanggalnya sudah lewat saat ditambahkan. */
  from?: string;
}

/**
 * Keputusan pengguna atas tagihan rutin. Tagihannya sendiri tidak disimpan:
 * setiap kali dibaca, `lib/bills.ts` mendeteksinya ulang dari riwayat, jadi
 * yang perlu diingat hanya mana yang dilacak, mana yang ditolak, dan mana
 * yang ditambahkan manual.
 */
export interface BillsState {
  tracked: string[];
  dismissed: string[];
  manual: ManualBill[];
}

export interface AppState {
  transactions: Transaction[];
  /** Fitur Anggaran sudah dihapus. Data lama dibiarkan apa adanya, tidak dibaca lagi. */
  budgets: Budget[];
  /** Fitur Tabungan sudah dihapus. Setoran lama tetap dikurangkan dari saldo. */
  goals: Goal[];
  bills: BillsState;
  settings: Settings;
}

/** Budget health thresholds from the PRD: <70% aman, 70–90% waspada, >90% overbudget. */
export type BudgetStatus = "safe" | "warning" | "over";
