"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/pulse/ui";

async function send(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? "That didn't go through. Try again.");
  return data;
}

const ago = (iso) => {
  const h = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (h < 1) return "just now";
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const BUDGET = { shoestring: "Under ₹25k pp", comfortable: "₹25k–50k pp", premium: "₹50k–1L pp", luxury: "₹1L+ pp" };

/** The few facts agents choose by, as chips: checked, when, people, budget, type. */
function Facts({ listing }) {
  const chips = [];
  if (listing.verifiedAt) chips.push("✓ Checked");
  if (listing.travelMonth) {
    const [y, m] = listing.travelMonth.split("-");
    chips.push(`${MONTHS[Number(m) - 1] ?? ""} ${y}`);
  }
  if (listing.groupSize) chips.push(`${listing.groupSize} people`);
  if (listing.budgetBand && BUDGET[listing.budgetBand]) chips.push(BUDGET[listing.budgetBand]);
  if (listing.tripType) chips.push(listing.tripType[0].toUpperCase() + listing.tripType.slice(1));
  if (!chips.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <span key={c} className="rounded-full bg-card px-2.5 py-1 text-[11.5px] font-semibold text-graphite ring-1 ring-haze">
          {c}
        </span>
      ))}
    </div>
  );
}

/** The two lists on the Leads tab: for sale, and the ones you bought. */
export default function LeadMarket({ forSale, bought, progress, creditReasons }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(forSale.length || !bought.length ? "sale" : "mine");
  const [reporting, setReporting] = useState(null);

  async function act(key, url, method, body) {
    setBusy(key);
    setError(null);
    try {
      await send(url, method, body);
      setReporting(null);
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-5">
      <div className="flex gap-1 rounded-2xl bg-mist-card p-1 ring-1 ring-haze" role="tablist">
        {[
          ["sale", `For sale · ${forSale.length}`],
          ["mine", `Bought · ${bought.length}`],
        ].map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`tap h-10 flex-1 rounded-xl text-[13.5px] font-semibold ${tab === key ? "bg-card text-graphite shadow-sm" : "text-graphite-mute"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-2xl bg-flare/10 px-4 py-2.5 text-[13px] font-medium text-flare">
          {error}
        </p>
      )}

      {tab === "sale" &&
        (forSale.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No leads match">New checked enquiries show here as soon as YaadiGo lists them. Try fewer filters.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {forSale.map(({ listing, buyers, state }) => (
              <li key={listing.id} className="rounded-3xl bg-mist-card p-4 ring-1 ring-haze">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-grotesk text-[17px] font-bold">{listing.destination}</p>
                    <p className="text-[12.5px] text-graphite-mute">
                      {listing.firstName ? `${listing.firstName} · ` : ""}
                      {ago(listing.createdAt)} · {buyers} of {listing.maxBuyers} bought
                    </p>
                  </div>
                  <p className="shrink-0 rounded-full bg-lime px-2.5 py-1 text-[12.5px] font-bold text-night tabular-nums">
                    {listing.priceCredits} credits
                  </p>
                </div>
                <Facts listing={listing} />
                <p className="mt-2.5 whitespace-pre-line text-[13.5px] leading-relaxed text-graphite">{listing.request}</p>
                <button
                  disabled={!state.ok || busy !== null}
                  onClick={() => act(listing.id, `/api/partner/leads/${listing.id}/buy`, "POST")}
                  className="tap mt-3 h-11 w-full rounded-2xl bg-night text-[14px] font-semibold text-night-text disabled:bg-haze disabled:text-graphite-mute"
                >
                  {busy === listing.id ? "Buying…" : state.ok ? `Buy for ${listing.priceCredits} credits` : state.reason}
                </button>
              </li>
            ))}
          </ul>
        ))}

      {tab === "mine" &&
        (bought.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="Nothing bought yet">Leads you buy show here with the traveller’s number.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {bought.map(({ purchase, listing, contact, canClaim }) => (
              <li key={purchase.id} className="rounded-3xl bg-mist-card p-4 ring-1 ring-haze">
                <p className="truncate font-grotesk text-[17px] font-bold">{listing.destination}</p>
                <p className="text-[12.5px] text-graphite-mute">
                  Bought {ago(purchase.createdAt)} for {purchase.priceCredits} credits
                </p>

                {purchase.creditedAt ? (
                  <p className="mt-2.5 text-[13.5px] text-graphite-mute">Reported and credited back. The contact is no longer shown.</p>
                ) : (
                  <>
                    {contact && (
                      <div className="mt-2.5 rounded-2xl bg-card p-3 ring-1 ring-haze">
                        <p className="font-semibold">{contact.name}</p>
                        <div className="mt-1.5 flex flex-wrap gap-2 text-[13.5px]">
                          {contact.phone && (
                            <a href={`tel:${contact.phone}`} className="tap rounded-xl bg-night px-3 py-1.5 font-semibold text-night-text">
                              Call {contact.phone}
                            </a>
                          )}
                          {contact.email && (
                            <a href={`mailto:${contact.email}`} className="tap rounded-xl bg-mist-card px-3 py-1.5 font-semibold ring-1 ring-haze">
                              Email
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                    <p className="mt-2.5 whitespace-pre-line text-[13px] leading-relaxed text-graphite-mute">{listing.request}</p>

                    <label className="mt-3 block text-[12px] font-semibold text-graphite-mute" htmlFor={`p-${purchase.id}`}>
                      Where you’ve got to
                    </label>
                    <select
                      id={`p-${purchase.id}`}
                      value={purchase.progress ?? "new"}
                      disabled={busy !== null}
                      onChange={(e) => act(purchase.id, `/api/partner/leads/purchases/${purchase.id}`, "PATCH", { progress: e.target.value })}
                      className="mt-1 h-11 w-full rounded-2xl bg-card px-3 text-[14px] ring-1 ring-haze"
                    >
                      {progress.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>

                    {canClaim &&
                      (reporting === purchase.id ? (
                        <div className="mt-3 space-y-2">
                          <p className="text-[12.5px] font-semibold text-graphite-mute">What was wrong?</p>
                          {creditReasons.map((r) => (
                            <button
                              key={r.value}
                              disabled={busy !== null}
                              onClick={() => act(purchase.id, `/api/partner/leads/purchases/${purchase.id}`, "PATCH", { creditReason: r.value })}
                              className="tap block h-10 w-full rounded-2xl bg-card px-3 text-left text-[13.5px] ring-1 ring-haze"
                            >
                              {r.label}
                            </button>
                          ))}
                          <button onClick={() => setReporting(null)} className="tap text-[13px] font-semibold text-graphite-mute">
                            Keep this lead
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => setReporting(purchase.id)} className="tap mt-3 text-[13px] font-semibold text-flare">
                          Report a bad lead for credits back
                        </button>
                      ))}
                  </>
                )}
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
