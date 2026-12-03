import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { AppShell } from "@/components/shell/AppShell";
import { RegisterServiceWorker } from "@/components/shell/RegisterServiceWorker";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Dompet — Personal Finance Dashboard",
    template: "%s · Dompet",
  },
  description:
    "Mobile-first personal finance dashboard: log daily transactions, set monthly budgets, and reach your savings goals. Your data stays on your device.",
  applicationName: "Dompet",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Dompet",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Zoom stays available — never trap users who need to magnify numbers.
  maximumScale: 5,
  viewportFit: "cover",
  // Satu nilai, bukan sepasang yang dipisah `prefers-color-scheme`: ketiga tema
  // bawaan sekarang gelap, dan `applyTheme()` menimpa isi meta ini begitu tema
  // tersimpan dibaca. Dua tag `theme-color` justru membuat penimpaan itu meleset
  // ke tag yang salah, karena `querySelector` hanya mengambil yang pertama.
  themeColor: "#8cc4f5",
};

/**
 * Applies the saved theme before first paint so there's no flash of the wrong
 * palette. It mutates `data-theme` on <html>, which is why the element below
 * carries `suppressHydrationWarning`.
 */
const THEME_BOOTSTRAP = `(function(){var d=document.documentElement;try{var s=localStorage.getItem("dompet.state.v1");var g=s?JSON.parse(s).settings:null;var t=g?g.theme:null;if(!t||t==="warm"||t==="noir"||t==="glass"||(t==="mono"&&!(g.uiVersion>=2))){t="langit";}d.dataset.theme=t;d.lang=g&&g.language==="id"?"id":"en";}catch(e){d.dataset.theme="langit";}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="langit"
      suppressHydrationWarning
      className={`${jakarta.variable} h-full antialiased`}
    >
      <head>
        {/* Runs before first paint so a Mono or Midnight user never sees a flash
            of Langit, and sets the page language before first paint. `suppressHydrationWarning`: React must not reconcile a script
            whose side effect (mutating data-theme) it did not perform itself. */}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
      </head>
      <body className="min-h-full font-sans">
        <a
          href="#konten"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-on-brand"
        >
          Skip to content
        </a>
        <AppShell>{children}</AppShell>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
