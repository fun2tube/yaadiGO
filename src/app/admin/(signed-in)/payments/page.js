import { redirect } from "next/navigation";

/** Payments is a tab inside Bookings now. Old links and bookmarks still land. */
export default async function OldPaymentsPage({ searchParams }) {
  const params = Object.entries((await searchParams) ?? {}).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((one) => [k, one]));
  redirect(`/admin/bookings/payments${params.length ? `?${new URLSearchParams(params)}` : ""}`);
}
