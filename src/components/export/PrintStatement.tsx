"use client";

import { getCategory } from "@/lib/categories";
import { formatDate, formatIDR, monthLabel } from "@/lib/format";
import type { BudgetSummary, MonthTotals } from "@/lib/stats";
import type { Transaction } from "@/lib/types";
import { tr } from "@/lib/i18n";

/**
 * Tata letak khusus cetak — tidak pernah terlihat di layar.
 *
 * Bentuknya sengaja seperti laporan keuangan cetak, bukan salinan dashboard:
 * kop, periode, ringkasan, rekap anggaran per kategori, lalu daftar transaksi
 * lengkap. Tanpa grafik, tanpa warna, tanpa navigasi — semuanya cuma memakan
 * tinta dan mengurangi keterbacaan di atas kertas.
 */
export function PrintStatement({
  monthKey,
  transactions,
  totals,
  ownerName,
  scopeLabel,
}: {
  monthKey: string;
  transactions: Transaction[];
  summary: BudgetSummary;
  totals: MonthTotals;
  ownerName: string;
  scopeLabel: string;
}) {
  const rows = [...transactions].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt,
  );

  return (
    <div className="dp-print-only text-[11pt] text-black">
      {/* Kop */}
      <header style={{ borderBottom: "2px solid #000", paddingBottom: "8pt" }}>
        <h1 className="text-[20pt] font-bold leading-tight">{tr("Laporan Keuangan")}</h1>
        <p className="mt-1 text-[11pt]">
          {ownerName ? `${ownerName} · ` : ""}
          {scopeLabel}
        </p>
        <p className="mt-0.5 text-[9pt]" style={{ color: "#555" }}>
          {tr("Dibuat {v0} · ZWallet", { v0: formatDate(new Date().toISOString().slice(0, 10)) })}
        </p>
      </header>

      {/* Ringkasan */}
      <section style={{ marginTop: "14pt" }}>
        <h2 className="text-[13pt] font-bold">{tr("Ringkasan {v0}", { v0: monthLabel(monthKey) })}</h2>
        <table className="mt-2 w-full text-[11pt]" style={{ borderCollapse: "collapse" }}>
          <tbody>
            <SummaryRow label={tr("Total pemasukan")} value={formatIDR(totals.income)} />
            <SummaryRow label={tr("Total pengeluaran")} value={formatIDR(totals.expense)} />
            <SummaryRow
              label={tr("Selisih")}
              value={formatIDR(totals.net)}
              bold
            />
          </tbody>
        </table>
      </section>


      {/* Transaksi */}
      <section style={{ marginTop: "16pt" }}>
        <h2 className="text-[13pt] font-bold">{tr("Rincian Transaksi ({v0})", { v0: rows.length })}</h2>
        {rows.length ? (
          <table className="mt-2 w-full text-[9.5pt]" style={{ borderCollapse: "collapse" }}>
            <thead className="dp-print-head">
              <tr>
                <Th>{tr("Tanggal")}</Th>
                <Th>{tr("Kategori")}</Th>
                <Th>{tr("Catatan")}</Th>
                <Th align="right">{tr("Nominal")}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="dp-print-row">
                  <Td>{formatDate(t.date)}</Td>
                  <Td>{getCategory(t.categoryId).label}</Td>
                  <Td>{t.note || "—"}</Td>
                  <Td align="right">
                    {t.type === "in" ? "+" : "−"}
                    {formatIDR(t.amount)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2 text-[10pt]">{tr("Tidak ada transaksi pada periode ini.")}</p>
        )}
      </section>

      <footer
        style={{ marginTop: "18pt", borderTop: "1px solid #999", paddingTop: "6pt", color: "#555" }}
        className="text-[8.5pt]"
      >
        {tr(
          "Data berasal dari penyimpanan lokal perangkat. Laporan ini dibuat sendiri oleh pengguna dan bukan dokumen resmi dari lembaga keuangan mana pun.",
        )}
      </footer>
    </div>
  );
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <tr>
      <td style={{ padding: "3pt 0", borderBottom: "1px solid #ddd" }}>{label}</td>
      <td
        style={{
          padding: "3pt 0",
          borderBottom: "1px solid #ddd",
          textAlign: "right",
          fontWeight: bold ? 700 : 400,
        }}
      >
        {value}
      </td>
    </tr>
  );
}

function Th({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <th
      style={{
        textAlign: align,
        padding: "4pt 4pt",
        borderBottom: "1.5px solid #000",
        fontWeight: 700,
      }}
    >
      {children}
    </th>
  );
}

function Td({ children, align = "left" }: { children: React.ReactNode; align?: "left" | "right" }) {
  return (
    <td style={{ textAlign: align, padding: "3pt 4pt", borderBottom: "1px solid #e5e5e5" }}>
      {children}
    </td>
  );
}
