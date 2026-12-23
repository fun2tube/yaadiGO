import Link from "next/link";

/** Everything about a booking sits under these, in one place (Pankaj, Dec 23). */
export const BOOKING_TABS = [
  { value: "open", label: "Open" },
  { value: "requested", label: "To confirm" },
  { value: "confirmed", label: "Awaiting payment" },
  { value: "cancel", label: "Cancellations" },
  { value: "payments", label: "Payments", href: "/admin/bookings/payments" },
  { value: "all", label: "All" },
];

/** `onPick` switches the list in place; without it every tab is a link. */
export default function BookingTabs({ active, counts = {}, onPick = null }) {
  return (
    <div className="mb-1 grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap">
      {BOOKING_TABS.map((tab) => {
        const on = active === tab.value;
        const cls = `flex min-h-11 items-center justify-center gap-1 rounded-xl border px-1.5 text-center text-[12.5px] font-semibold leading-tight sm:gap-1.5 sm:rounded-full sm:px-3.5 sm:text-[13px] ${
          on ? "border-ink bg-ink text-ink-text" : "border-paper-line-strong bg-card text-paper-text-muted"
        }`;
        const body = (
          <>
            {tab.label}
            {counts[tab.value] != null && (tab.value !== "cancel" || counts.cancel > 0) && <span className={`text-[11px] ${tab.value === "cancel" && counts.cancel > 0 && !on ? "font-bold text-danger" : "opacity-70"}`}>{counts[tab.value]}</span>}
          </>
        );
        return onPick && !tab.href ? (
          <button key={tab.value} type="button" onClick={() => onPick(tab.value)} className={cls}>{body}</button>
        ) : (
          <Link key={tab.value} href={tab.href ?? `/admin/bookings?tab=${tab.value}`} aria-current={on ? "page" : undefined} className={cls}>{body}</Link>
        );
      })}
    </div>
  );
}
