"use client";

import WhatsAppConfirm from "@/components/whatsapp-confirm";
import { track, useEnquiryAction } from "@/lib/analytics/track";

import { useEffect, useRef, useState } from "react";
import { submitEnquiry } from "@/app/actions/enquiry";
import { CheckIcon } from "@/components/icons";
import { CORPORATE_MODES as MODES } from "@/lib/site/corporate";

const PURPOSES = {
  offsite: ["Team bonding", "Annual offsite", "Leadership retreat", "Celebration", "Workation"],
  mice: ["Conference", "Sales meet", "Incentive trip", "Product launch", "Dealer meet"],
  desk: ["Flights", "Hotels", "Cabs", "Visas", "Event travel"],
};

const BUDGETS = ["Under ₹25,000", "₹25,000 – ₹50,000", "₹50,000 – ₹1,00,000", "Above ₹1,00,000"];

const VOLUMES = [
  { value: 5, label: "Under 10 a month" },
  { value: 25, label: "10 to 50 a month" },
  { value: 100, label: "50 to 150 a month" },
  { value: 200, label: "Over 150 a month" },
];

const field =
  "h-12 w-full rounded-2xl bg-white px-4 text-[15px] text-[#00390a] ring-1 ring-[#00390a]/15 outline-none placeholder:text-[#7b857e] focus:ring-2 focus:ring-[#0b6b25]";
const label = "mb-1.5 block text-[11.5px] font-bold uppercase tracking-wider text-[#0b6b25]";

/**
 * The brief, shaped like a boarding pass: pick what you need, fill five
 * fields, send. Everything else the team asks on the call.
 */
export default function CorporateBrief({ initialMode = "offsite" }) {
  const [state, formAction, pending] = useEnquiryAction(submitEnquiry);
  const [mode, setMode] = useState(MODES.find((m) => m.key === initialMode) ?? MODES[0]);
  const [people, setPeople] = useState(25);
  const [picked, setPicked] = useState([]);
  const errors = state.errors ?? {};
  const desk = mode.key === "desk";
  const sentTracked = useRef(false);
  useEffect(() => {
    if (state.status === "success" && !sentTracked.current) {
      sentTracked.current = true;
      track("corporate_brief_sent", { mode: mode.key });
    }
  }, [state.status, mode.key]);

  if (state.status === "success") {
    return (
      <div id="brief" className="rounded-[28px] bg-[#00390a] p-7 text-white shadow-2xl">
        <span className="grid h-11 w-11 place-items-center rounded-full bg-[#ffb21f] text-[#00390a]">
          <CheckIcon size={22} />
        </span>
        <h3 className="mt-4 font-display text-[26px] font-extrabold leading-tight">Brief received.</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-white/80">
          Someone from the YaadiGo team will call or WhatsApp you to talk it through, then send options with prices.
        </p>
        <WhatsAppConfirm href={state.whatsapp} className="mt-5" />
      </div>
    );
  }

  const toggle = (p) => setPicked((now) => (now.includes(p) ? now.filter((x) => x !== p) : [...now, p]));

  return (
    <form id="brief" action={formAction} className="scroll-mt-24 overflow-hidden rounded-[28px] bg-[#fffdf8] shadow-2xl ring-1 ring-[#00390a]/10">
      <div className="flex gap-1 bg-[#00390a] p-1.5" role="tablist" aria-label="What do you need?">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode.key === m.key}
            onClick={() => {
              setMode(m);
              setPicked([]);
            }}
            className={`tap h-10 flex-1 rounded-[18px] text-[13px] font-bold transition-colors ${
              mode.key === m.key ? "bg-[#ffb21f] text-[#00390a]" : "text-white/75 hover:text-white"
            }`}
          >
            {m.tab}
          </button>
        ))}
      </div>

      <div className="p-5 sm:p-6">
        <h3 className="font-display text-[21px] font-extrabold leading-snug text-[#00390a]">{mode.title}</h3>

        <input type="hidden" name="source" value={mode.source} />
        <input type="hidden" name="message" value={[mode.tab, picked.length ? `For: ${picked.join(", ")}` : null].filter(Boolean).join(". ")} />
        <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
          <label>
            Company website
            <input type="text" name="company_website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {PURPOSES[mode.key].map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={picked.includes(p)}
              onClick={() => toggle(p)}
              className={`tap rounded-full px-3.5 py-2 text-[13px] font-semibold ring-1 transition-colors ${
                picked.includes(p) ? "bg-[#0b6b25] text-white ring-[#0b6b25]" : "bg-white text-[#00390a] ring-[#00390a]/15"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          {desk ? (
            <div className="col-span-2">
              <label className={label} htmlFor="cb-volume">
                Trips your team takes
              </label>
              <select id="cb-volume" name="monthlyTrips" className={field} defaultValue="">
                <option value="">Pick one</option>
                {VOLUMES.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div>
                <span className={label}>Headcount</span>
                <div className="flex h-12 items-center justify-between rounded-2xl bg-white px-2 ring-1 ring-[#00390a]/15">
                  <button type="button" aria-label="Fewer people" onClick={() => setPeople((n) => Math.max(2, n - 5))} className="tap h-9 w-9 rounded-xl bg-[#f7f5ef] text-[18px] font-bold text-[#00390a]">
                    −
                  </button>
                  <input
                    name="groupSize"
                    inputMode="numeric"
                    aria-label="Headcount"
                    value={people}
                    onChange={(e) => setPeople(Number(e.target.value.replace(/\D/g, "")) || 0)}
                    className="w-14 bg-transparent text-center text-[17px] font-extrabold text-[#00390a] outline-none"
                  />
                  <button type="button" aria-label="More people" onClick={() => setPeople((n) => Math.min(999, n + 5))} className="tap h-9 w-9 rounded-xl bg-[#f7f5ef] text-[18px] font-bold text-[#00390a]">
                    +
                  </button>
                </div>
              </div>
              <div>
                <label className={label} htmlFor="cb-dates">
                  When
                </label>
                <input id="cb-dates" name="dates" placeholder="e.g. March" className={field} />
              </div>
            </>
          )}
          <div className="col-span-2">
            <label className={label} htmlFor="cb-where">
              {desk ? "Cities your team travels to" : "Where (or 'suggest something')"}
            </label>
            <input id="cb-where" name="destination" placeholder={desk ? "e.g. Mumbai, Bengaluru, Delhi" : "e.g. Rishikesh, Goa, Jaipur"} className={field} />
          </div>
          {!desk && (
            <div className="col-span-2">
              <label className={label} htmlFor="cb-budget">
                Budget per person
              </label>
              <select id="cb-budget" name="budget" className={field} defaultValue="">
                <option value="">Not sure yet</option>
                {BUDGETS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="col-span-2 sm:col-span-1">
            <label className={label} htmlFor="cb-company">
              Company
            </label>
            <input id="cb-company" name="company" autoComplete="organization" className={field} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={label} htmlFor="cb-name">
              Your name
            </label>
            <input id="cb-name" name="name" autoComplete="name" className={field} />
            {errors.name && <p className="mt-1 text-[12.5px] font-semibold text-[#b3160b]">{errors.name}</p>}
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={label} htmlFor="cb-phone">
              Phone or WhatsApp
            </label>
            <input id="cb-phone" name="phone" type="tel" autoComplete="tel" className={field} />
            {errors.phone && <p className="mt-1 text-[12.5px] font-semibold text-[#b3160b]">{errors.phone}</p>}
          </div>
          <div className="col-span-2 sm:col-span-1">
            <label className={label} htmlFor="cb-email">
              Work email
            </label>
            <input id="cb-email" name="email" type="email" autoComplete="email" className={field} />
            {errors.email && <p className="mt-1 text-[12.5px] font-semibold text-[#b3160b]">{errors.email}</p>}
          </div>
        </div>

        {state.status === "error" && !Object.keys(errors).length && (
          <p role="alert" className="mt-4 text-[13px] font-semibold text-[#b3160b]">
            {state.message ?? "That didn't go through. Try again, or WhatsApp us."}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="tap mt-5 h-14 w-full rounded-2xl bg-[#b3160b] text-[16px] font-extrabold text-white shadow-lg shadow-[#b3160b]/25 disabled:opacity-60"
        >
          {pending ? "Sending…" : "Send the brief"}
        </button>
        <p className="mt-2.5 text-center text-[12px] text-[#7b857e]">Free to ask. YaadiGo&apos;s own team replies.</p>
      </div>
    </form>
  );
}
