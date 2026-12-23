import { Badge } from "@/components/pulse/ui";
import { MONEY_STATES } from "@/lib/marketplace/ledger-shared";

const TONE = { unpaid: undefined, paid: "info", eligible: "warn", settled: "good" };

/** Each booking on a departure and where its money stands. */
export default function BookingMoney({ rows, className = "" }) {
  const shown = rows.filter((r) => r.status !== "cancelled" || r.collected > 0);
  if (shown.length === 0) return null;
  return (
    <ul className={`space-y-1.5 ${className}`}>
      {shown.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 text-[12.5px]">
          <span className="min-w-0 truncate">
            {r.name} · {r.travellers} · <span className="text-graphite-mute">{r.reference}</span>
            {/* Their ticket says the agent will call them, so the agent needs the number. */}
            {r.phone && r.collected > 0 && r.status !== "cancelled" && (
              <a href={`tel:+91${String(r.phone).replace(/\D/g, "").slice(-10)}`} className="block py-1 font-semibold text-accent-deep underline">
                Call {r.phone}
              </a>
            )}
          </span>
          <Badge tone={TONE[r.moneyState]}>{r.status === "cancelled" ? "Cancelled" : MONEY_STATES[r.moneyState]}</Badge>
        </li>
      ))}
    </ul>
  );
}
