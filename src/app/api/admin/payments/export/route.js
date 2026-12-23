import { authorise } from "@/lib/cms/auth";
import { listBookingsFor } from "@/lib/cms/bookings";
import { listRecords } from "@/lib/cms/records";
import { PAYMENTS } from "@/lib/crm/payments";
import { PAYMENT_VIEWS, buildPaymentRegister, paymentCsv } from "@/lib/crm/payment-register";
import { resolvePeriod } from "@/lib/crm/periods";

export const dynamic = "force-dynamic";

/** The Payments screen as CSV: the same rows, for the same person and filters. */
export async function GET(request) {
  const { user, denied } = await authorise("bookings.read");
  if (denied) return denied;
  const p = new URL(request.url).searchParams;
  const period = resolvePeriod(p.get("period") ?? "30d", { from: p.get("from"), to: p.get("to"), fallback: "30d" });
  const view = PAYMENT_VIEWS.some((v) => v.key === p.get("view")) ? p.get("view") : "all";
  const [payments, bookings] = await Promise.all([listRecords(PAYMENTS), listBookingsFor(user)]);
  const { rows } = buildPaymentRegister({ payments, bookings, period, view, query: p.get("q") ?? "" });
  // BOM so Excel opens Hindi names as UTF-8.
  return new Response(`\uFEFF${paymentCsv(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="yaadigo-payments-${period.key}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
