"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertIcon, ChevronIcon } from "@/components/icons";

/**
 * New quotation, step one: who is it for?
 *
 * Built for a customer who is on the phone, on WhatsApp or standing at the
 * desk. Type the number first: if we know it, their enquiry shows up and is
 * one tap away; if not, a name is enough to go on to the prices. Everything
 * typed here is carried into the quotation, so nothing is asked twice.
 */

const field =
  "h-11 w-full rounded-xl border border-paper-line-strong bg-card px-3 text-[15px] text-paper-text outline-none focus:border-accent sm:text-[14px]";
const label = "text-[12px] font-semibold text-paper-text-muted";

const quoteHref = (lead) =>
  lead.quotation ? `/admin/quotations/${lead.quotation.id}` : `/admin/quotations/new?lead=${encodeURIComponent(lead.id)}`;
const quoteLabel = (lead) =>
  !lead.quotation ? "Quote" : lead.quotation.draft ? `Finish v${lead.quotation.version}` : `Open v${lead.quotation.version}`;

function LeadRow({ lead }) {
  return (
    <Link href={quoteHref(lead)} className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-paper-line bg-card px-4 py-3 hover:border-accent">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-x-2">
          <strong className="text-[14.5px] text-paper-text">{lead.name}</strong>
          <span className="text-[12px] text-paper-text-faint">{lead.stage}</span>
        </span>
        <span className="block truncate text-[12.5px] text-paper-text-muted">{[lead.detail, lead.phone].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-accent-deep">
        {quoteLabel(lead)} <ChevronIcon size={12} />
      </span>
    </Link>
  );
}

export default function QuoteStart({ sources, initial, customer = null, canAdd = true, canSearch = true }) {
  const router = useRouter();
  const [tab, setTab] = useState(canAdd ? "new" : "known");
  const [form, setForm] = useState({
    phone: customer?.phone ?? "",
    name: customer?.name ?? "",
    email: customer?.email ?? "",
    destination: "",
    departureDate: "",
    groupSize: "",
    message: "",
    source: sources[0]?.value ?? "phone",
  });
  const [match, setMatch] = useState(null);
  const [busy, setBusy] = useState(null); // null | "blank" | "ai" | "tell"
  const [error, setError] = useState(null);
  const [passedOn, setPassedOn] = useState(null);

  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ q: "", ...initial });

  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

  // Whose number is this? Asked as soon as it is long enough to be one.
  const digits = form.phone.replace(/\D/g, "");
  const known = digits.length >= 10 ? digits.slice(-10) : "";
  const mail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()) ? form.email.trim() : "";
  const asking = known || mail;
  useEffect(() => {
    if (!asking) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const usp = new URLSearchParams({ phone: known, email: mail });
        const res = await fetch(`/api/admin/quotations/start?${usp}`, { signal: controller.signal });
        if (res.ok) setMatch({ of: `${known}|${mail}`, ...(await res.json()).match });
      } catch {
        // The save checks again, so a dropped connection here costs nothing.
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asking, known, mail]);
  const matched = asking && match?.of === `${known}|${mail}` ? match : null;

  const q = query.trim();
  useEffect(() => {
    if (!canSearch || q === found.q) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/quotations/start?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (res.ok) setFound({ q, ...(await res.json()) });
      } catch {
        // Keep what is on screen; the next keystroke asks again.
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, found.q, canSearch]);

  const formRef = useRef(null);

  async function add(how) {
    if (!formRef.current?.reportValidity()) return;
    setBusy(how);
    setError(null);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, forQuote: true, tellOwner: how === "tell" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.heldBy) {
        setMatch({ of: `${known}|${mail}`, heldBy: data.heldBy });
        return;
      }
      if (!res.ok) {
        setError(data.message ?? "That didn't save. Try again.");
        return;
      }
      if (data.passedOn) {
        setPassedOn(matched?.heldBy ?? "Your colleague");
        return;
      }
      router.push(`/admin/quotations/new?lead=${encodeURIComponent(data.lead.id)}${how === "ai" ? "&draft=1" : ""}`);
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const pick = (c) => {
    setForm((f) => ({ ...f, name: c.name, phone: c.phone, email: c.email }));
    setTab("new");
  };

  const tabCls = (on) =>
    `h-10 flex-1 rounded-xl text-[13.5px] font-bold ${on ? "bg-card text-paper-text shadow-sm" : "text-paper-text-muted"}`;

  return (
    <div className="max-w-2xl">
      {canAdd && canSearch && (
        <div className="flex gap-1 rounded-2xl bg-paper-dim p-1" role="tablist" aria-label="Who is it for">
          <button type="button" role="tab" aria-selected={tab === "new"} onClick={() => setTab("new")} className={tabCls(tab === "new")}>
            New enquiry
          </button>
          <button type="button" role="tab" aria-selected={tab === "known"} onClick={() => setTab("known")} className={tabCls(tab === "known")}>
            Already with us
          </button>
        </div>
      )}

      {tab === "new" && canAdd && (
        <form
          ref={formRef}
          onSubmit={(event) => {
            event.preventDefault();
            add("blank");
          }}
          className="mt-3 grid grid-cols-2 gap-3 rounded-2xl border border-paper-line bg-card p-4"
        >
          <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
            <span className={label}>Phone</span>
            <input className={field} type="tel" inputMode="tel" autoComplete="off" autoFocus={!customer} value={form.phone} onChange={set("phone")} required={!mail} placeholder="98765 43210" />
          </label>
          <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
            <span className={label}>Name</span>
            <input className={field} autoComplete="off" value={form.name} onChange={set("name")} required minLength={2} />
          </label>

          {matched?.lead && (
            <div className="col-span-2">
              <p className="mb-1.5 text-[12.5px] font-semibold text-paper-text">They already have an open enquiry. Carry on with it:</p>
              <LeadRow lead={matched.lead} />
            </div>
          )}
          {matched?.heldBy && (
            <div className="col-span-2 rounded-2xl border border-warn/40 bg-warn/10 p-3.5">
              {passedOn ? (
                <p className="text-[13px] font-semibold text-paper-text">Passed on. {passedOn} has your note and an alert.</p>
              ) : (
                <>
                  <p className="text-[13px] leading-relaxed text-paper-text">
                    <strong>{matched.heldBy}</strong> is already working with this customer. Add what they said below and pass it on, or ask your manager to move the lead to you.
                  </p>
                  <button type="button" disabled={Boolean(busy)} onClick={() => add("tell")} className="mt-2.5 h-10 rounded-xl bg-ink px-4 text-[13px] font-bold text-ink-text disabled:opacity-50">
                    {busy === "tell" ? "Passing it on…" : `Pass it to ${matched.heldBy}`}
                  </button>
                </>
              )}
            </div>
          )}

          <label className="col-span-2 flex flex-col gap-1">
            <span className={label}>Where to</span>
            <input className={field} value={form.destination} onChange={set("destination")} placeholder="Kashmir, Spiti, Bali…" />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className={label}>Travel date</span>
            <input className={field} type="date" value={form.departureDate} onChange={set("departureDate")} />
          </label>
          <label className="flex min-w-0 flex-col gap-1">
            <span className={label}>People</span>
            <input className={field} inputMode="numeric" pattern="[0-9]*" value={form.groupSize} onChange={set("groupSize")} placeholder="2" />
          </label>

          <fieldset className="col-span-2">
            <legend className={label}>How they reached us</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {sources.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  aria-pressed={form.source === s.value}
                  onClick={() => setForm((f) => ({ ...f, source: s.value }))}
                  className={`h-9 rounded-full border px-3.5 text-[12.5px] font-semibold ${
                    form.source === s.value ? "border-accent bg-accent text-white" : "border-paper-line-strong text-paper-text-muted"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
            <span className={label}>Email, if they gave one</span>
            <input className={field} type="email" autoComplete="off" value={form.email} onChange={set("email")} />
          </label>
          <label className="col-span-2 flex flex-col gap-1 sm:col-span-1">
            <span className={label}>What they asked for</span>
            <input className={field} value={form.message} onChange={set("message")} placeholder="4 star, breakfast, no flights" />
          </label>

          {error && (
            <p className="col-span-2 flex items-start gap-1.5 text-[13px] font-semibold text-danger">
              <AlertIcon size={13} /> {error}
            </p>
          )}

          {!matched?.heldBy && (
            <div className="col-span-2 flex flex-col gap-2 sm:flex-row">
              <button type="submit" disabled={Boolean(busy)} className="h-12 flex-1 rounded-xl bg-accent px-4 text-[14.5px] font-bold text-white disabled:opacity-50">
                {busy === "blank" ? "Opening…" : "Add and write the quotation"}
              </button>
              <button
                type="button"
                disabled={Boolean(busy) || !form.destination.trim()}
                onClick={() => add("ai")}
                className="h-12 rounded-xl border border-accent px-4 text-[13.5px] font-bold text-accent-deep disabled:opacity-40"
              >
                {busy === "ai" ? "Opening…" : "Add and draft it with AI"}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === "known" && canSearch && (
        <section className="mt-3">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, phone or place"
            aria-label="Find a customer"
            className={field}
          />
          {found.leads.length > 0 && (
            <>
              <h2 className="mt-4 text-[12.5px] font-semibold text-paper-text-muted">{found.q ? "Open enquiries" : "Newest open enquiries"}</h2>
              <div className="mt-2 flex flex-col gap-2">
                {found.leads.map((lead) => (
                  <LeadRow key={lead.id} lead={lead} />
                ))}
              </div>
            </>
          )}
          {found.customers.length > 0 && (
            <>
              <h2 className="mt-4 text-[12.5px] font-semibold text-paper-text-muted">Customers from before</h2>
              <div className="mt-2 flex flex-col gap-2">
                {found.customers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => pick(c)}
                    disabled={!canAdd}
                    className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-paper-line bg-card px-4 py-3 text-left hover:border-accent"
                  >
                    <span className="min-w-0">
                      <strong className="block text-[14.5px] text-paper-text">{c.name}</strong>
                      <span className="block truncate text-[12.5px] text-paper-text-muted">{c.detail}</span>
                    </span>
                    <span className="shrink-0 text-[13px] font-bold text-accent-deep">New trip</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {!found.leads.length && !found.customers.length && (
            <p className="mt-4 rounded-2xl border border-dashed border-paper-line-strong p-6 text-center text-[13.5px] text-paper-text-muted">
              {found.q ? `Nobody matches “${found.q}”.` : "No open enquiries yet."}{" "}
              {canAdd && (
                <button type="button" onClick={() => setTab("new")} className="font-bold text-accent-deep underline">
                  Add them
                </button>
              )}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
