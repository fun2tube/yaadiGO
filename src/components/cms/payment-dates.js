"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PERIOD_OPTIONS } from "@/lib/crm/periods";

const field = "h-11 min-w-0 rounded-xl border border-paper-line-strong bg-card px-3 text-[13.5px] text-paper-text";

/** Which dates the payments are from: one list, and two dates only for "Custom". */
export default function PaymentDates({ period, view, q = "", from, to }) {
  const router = useRouter();
  const [custom, setCustom] = useState(period === "custom");
  const go = (patch) => {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries({ view, q, ...patch })) if (v) usp.set(k, v);
    router.push(`?${usp}`);
  };

  return (
    <div className="flex flex-wrap gap-2">
      <select
        aria-label="Dates"
        value={custom ? "custom" : period}
        onChange={(e) => {
          setCustom(e.target.value === "custom");
          if (e.target.value !== "custom") go({ period: e.target.value });
        }}
        className={`${field} flex-1 font-semibold`}
      >
        {PERIOD_OPTIONS.map((p) => <option key={p.key} value={p.key}>{p.key === "custom" ? "Pick dates" : p.label}</option>)}
        <option value="any">Any time</option>
      </select>
      {custom && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            go({ period: "custom", from: f.get("from"), to: f.get("to") });
          }}
          className="grid w-full grid-cols-[1fr_1fr_auto] gap-2"
        >
          <input type="date" name="from" aria-label="From" required defaultValue={from} className={field} />
          <input type="date" name="to" aria-label="To" required defaultValue={to} className={field} />
          <button type="submit" className="h-11 rounded-xl bg-ink px-4 text-[13px] font-bold text-ink-text">Show</button>
        </form>
      )}
    </div>
  );
}
