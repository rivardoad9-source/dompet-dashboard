import type { BillStatus } from "@/lib/bills";
import { dateInline } from "@/lib/format";
import { dateLocale, tr } from "@/lib/i18n";

/** "due tomorrow", "2 days late", "paid yesterday". Selalu di tengah baris, jadi huruf kecil. */
export function billWhen(b: BillStatus): string {
  if (b.paid && b.paidOn) return tr("dibayar {v0}", { v0: dateInline(b.paidOn) });
  if (b.daysUntil < 0) return tr("telat {v0} hari", { v0: -b.daysUntil });
  if (b.daysUntil === 0) return tr("jatuh tempo hari ini");
  if (b.daysUntil === 1) return tr("jatuh tempo besok");
  return tr("jatuh tempo {v0}", { v0: b.due.toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short" }).replace(",", "") });
}
