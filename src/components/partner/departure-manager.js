"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  POLICY_TEMPLATES,
  SHARING_KINDS,
  formatRupees,
  minBookingAmount,
  offerFromDeparture,
  policyLines,
} from "@/lib/partners/offers-shared";
import { checkOffer } from "@/lib/partners/offers-check";
import {
  dateRange,
  priceLine,
  travellerLine,
} from "@/lib/partners/review-view";

/**
 * The agent's departures on one trip: add a date, change one, block seats
 * sold offline, and see what is waiting for YaadiGo or was sent back.
 *
 * The form checks itself with the same rules the server uses
 * (checkOffer), so a problem shows before anything is sent.
 */

const today = () => new Date().toISOString().slice(0, 10);

function blankForm() {
  return {
    start: "",
    end: "",
    quad: "",
    triple: "",
    double: "",
    bookingAmount: "",
    policy: "standard",
    capacity: "16",
    yaadigoSeats: "10",
    minToRun: "6",
    cutoffDays: "7",
    captainName: "",
    captainAbout: "",
  };
}

function formFrom(offer) {
  const s = (v) => (v == null ? "" : String(v));
  return {
    start: s(offer.start),
    end: s(offer.end),
    quad: s(offer.prices?.quad),
    triple: s(offer.prices?.triple),
    double: s(offer.prices?.double),
    bookingAmount: s(offer.bookingAmount),
    policy: offer.policy ?? "standard",
    capacity: s(offer.capacity),
    yaadigoSeats: s(offer.yaadigoSeats),
    minToRun: s(offer.minToRun),
    cutoffDays: s(offer.cutoffDays ?? 7),
    captainName: s(offer.captainName),
    captainAbout: s(offer.captainAbout),
  };
}

function payloadFrom(form) {
  const num = (v) => (String(v).trim() === "" ? null : Number(v));
  return {
    start: form.start,
    end: form.end,
    prices: Object.fromEntries(
      SHARING_KINDS.map((k) => [k.id, num(form[k.id])]),
    ),
    bookingAmount: num(form.bookingAmount),
    policy: form.policy,
    capacity: num(form.capacity),
    yaadigoSeats: num(form.yaadigoSeats) ?? 0,
    minToRun: num(form.minToRun) ?? 0,
    cutoffDays: num(form.cutoffDays) ?? 7,
    captainName: String(form.captainName ?? "").trim(),
    captainAbout: String(form.captainAbout ?? "").trim(),
  };
}

const STATUS = {
  live: { label: "Live", cls: "bg-lime-soft text-lime-ink" },
  waiting: { label: "Waiting for review", cls: "bg-sun-soft text-warn" },
  returned: { label: "Sent back", cls: "bg-flare-soft text-flare" },
  closed: { label: "Closed", cls: "bg-paper-dim text-paper-text-muted" },
  soldout: { label: "Sold out", cls: "bg-accent-soft text-accent-deep" },
};

function Pill({ kind }) {
  const s = STATUS[kind] ?? STATUS.live;
  return (
    <span
      className={`inline-flex h-5 items-center rounded-full px-2 text-[10.5px] font-semibold ${s.cls}`}
    >
      {s.label}
    </span>
  );
}

async function call(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(data.message ?? "That didn't go through. Try again.");
  return data;
}

export default function DepartureManager({
  assignmentId,
  departures,
  newDates,
  commissionBps,
  commissionFixed = null,
  canEdit,
}) {
  const router = useRouter();
  const [editor, setEditor] = useState(null); // { mode: "add" | "edit", departure?, form }
  const [flash, setFlash] = useState(null);

  const openAdd = (offer) =>
    setEditor({ mode: "add", form: offer ? formFrom(offer) : blankForm() });
  const openEdit = (d, offer) =>
    setEditor({
      mode: "edit",
      departure: d,
      form: formFrom(offer ?? offerFromDeparture(d)),
    });

  async function withdraw(changeId) {
    try {
      await call(`/api/partner/changes/${changeId}`, "DELETE");
      setFlash("Taken back.");
      router.refresh();
    } catch (e) {
      setFlash(e.message);
    }
  }

  const empty = departures.length === 0 && newDates.length === 0;

  return (
    <section aria-labelledby="deps" className="mt-6">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 id="deps" className="text-[15px] font-semibold text-paper-text">
          Departures
        </h2>
        {canEdit && (
          <button
            type="button"
            onClick={() => openAdd()}
            className="h-8 rounded-full bg-accent px-3.5 text-[12px] font-semibold text-white hover:bg-accent-deep"
          >
            + Add a date
          </button>
        )}
      </div>
      {flash && (
        <p className="mb-2 text-[12.5px] font-medium text-accent-deep">
          {flash}
        </p>
      )}

      {empty ? (
        <p className="border-t border-paper-line py-4 text-[13.5px] text-paper-text-muted">
          No dates yet.{" "}
          {canEdit
            ? "Add your first date: YaadiGo checks it, then it goes on sale."
            : "The main agent adds dates."}
        </p>
      ) : (
        <ul className="divide-y divide-paper-line border-y border-paper-line">
          {newDates.map((c) => (
            <li key={c.id} className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-paper-text">
                    {dateRange(c.proposed.start, c.proposed.end)}{" "}
                    <Pill
                      kind={c.status === "returned" ? "returned" : "waiting"}
                    />
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-paper-text-faint">
                    {priceLine(c.proposed.prices)}
                  </p>
                  {c.status === "returned" && c.note && (
                    <p className="mt-1.5 text-[12.5px] text-flare">
                      YaadiGo: {c.note}
                    </p>
                  )}
                </div>
                {canEdit &&
                  (c.status === "returned" ? (
                    <button
                      type="button"
                      onClick={() => openAdd(c.proposed)}
                      className="h-8 shrink-0 rounded-full border border-paper-line px-3 text-[12px] font-semibold text-accent hover:border-accent"
                    >
                      Fix and resend
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => withdraw(c.id)}
                      className="h-8 shrink-0 px-2 text-[12px] font-medium text-paper-text-faint hover:text-flare"
                    >
                      Take back
                    </button>
                  ))}
              </div>
            </li>
          ))}
          {departures.map((d) => (
            <DepartureRow
              key={d.id}
              d={d}
              assignmentId={assignmentId}
              canEdit={canEdit}
              onEdit={(offer) => openEdit(d, offer)}
              onWithdraw={withdraw}
              onDone={(msg) => {
                setFlash(msg);
                router.refresh();
              }}
            />
          ))}
        </ul>
      )}

      {editor &&
        createPortal(
          <OfferEditor
            editor={editor}
            assignmentId={assignmentId}
            commissionBps={commissionBps}
            commissionFixed={commissionFixed}
            onClose={() => setEditor(null)}
            onSaved={(msg) => {
              setEditor(null);
              setFlash(msg);
              router.refresh();
            }}
          />,
          document.body,
        )}
    </section>
  );
}

function DepartureRow({
  d,
  assignmentId,
  canEdit,
  onEdit,
  onWithdraw,
  onDone,
}) {
  const [offline, setOffline] = useState(null);
  const [error, setError] = useState(null);
  const taken = (d.booked ?? 0) + (d.held ?? 0);
  const kind =
    d.status === "soldout"
      ? "soldout"
      : ["closed", "completed"].includes(d.status)
        ? "closed"
        : "live";
  const change = d.change;

  async function saveOffline() {
    setError(null);
    try {
      const out = await call(
        `/api/partner/assignments/${assignmentId}/departures/${d.id}`,
        "POST",
        { blocked: Number(offline) },
      );
      setOffline(null);
      onDone(
        `${out.blocked} offline ${out.blocked === 1 ? "place" : "places"} blocked. ${out.seatsLeft} left to sell.`,
      );
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <li className="py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[13.5px] font-medium text-paper-text">
            {dateRange(d.start, d.end)} <Pill kind={kind} />
          </p>
          <p className="mt-0.5 truncate text-[12px] text-paper-text-faint">
            {priceLine(d.prices ?? { triple: d.price })}
          </p>
          <div className="mt-2 flex max-w-sm items-center gap-2.5">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-paper-line">
              <span
                className="block h-full rounded-full bg-accent"
                style={{
                  width: `${d.capacity ? Math.max(2, Math.round(((taken + (d.blocked ?? 0)) / d.capacity) * 100)) : 0}%`,
                }}
              />
            </span>
            <span className="shrink-0 whitespace-nowrap text-[11.5px] text-paper-text-faint">
              {taken} booked{d.blocked ? ` · ${d.blocked} offline` : ""} ·{" "}
              {d.placesLeft ?? d.seatsLeft ?? 0} left
            </span>
          </div>
          {change?.status === "pending" && (
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-warn">
              New prices or dates waiting for YaadiGo.
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onWithdraw(change.id)}
                  className="font-medium text-paper-text-faint underline-offset-2 hover:text-flare hover:underline"
                >
                  Take back
                </button>
              )}
            </p>
          )}
          {change?.status === "returned" && (
            <p className="mt-1.5 text-[12px] text-flare">
              Your change was sent back: {change.note}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(change.proposed)}
                  className="ml-2 font-semibold text-accent hover:underline"
                >
                  Fix and resend
                </button>
              )}
            </p>
          )}
        </div>
        {canEdit && kind !== "closed" && (
          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() =>
                setOffline(offline === null ? String(d.blocked ?? 0) : null)
              }
              className="h-8 px-2 text-[12px] font-medium text-paper-text-muted hover:text-accent"
            >
              Offline seats
            </button>
            <button
              type="button"
              onClick={() => onEdit()}
              className="h-8 rounded-full border border-paper-line px-3 text-[12px] font-semibold text-accent hover:border-accent"
            >
              Edit
            </button>
          </div>
        )}
      </div>
      {offline !== null && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg bg-paper-dim/60 px-3 py-2">
          <label
            htmlFor={`off-${d.id}`}
            className="text-[12px] text-paper-text-muted"
          >
            Places sold outside YaadiGo
          </label>
          <input
            id={`off-${d.id}`}
            type="number"
            inputMode="numeric"
            min={0}
            value={offline}
            onChange={(e) => setOffline(e.target.value)}
            className="h-8 w-16 rounded-md border border-paper-line bg-card px-2 text-[13px] outline-none focus:border-accent/60"
          />
          <button
            type="button"
            onClick={saveOffline}
            className="h-8 rounded-full bg-accent px-3 text-[12px] font-semibold text-white hover:bg-accent-deep"
          >
            Block
          </button>
          {error && <p className="w-full text-[12px] text-flare">{error}</p>}
        </div>
      )}
    </li>
  );
}

const input =
  "h-10 w-full rounded-lg border border-paper-line bg-card px-3 text-[13.5px] text-paper-text outline-none placeholder:text-paper-text-faint focus:border-accent/60";

function Field({ label, hint, children, htmlFor }) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-1 block text-[12px] font-medium text-paper-text-muted"
      >
        {label}
      </label>
      {children}
      {hint && (
        <p className="mt-1 text-[11.5px] text-paper-text-faint">{hint}</p>
      )}
    </div>
  );
}

function OfferEditor({
  editor,
  assignmentId,
  commissionBps,
  commissionFixed,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(editor.form);
  const [problems, setProblems] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const d = editor.departure;
  const committed = d ? (d.booked ?? 0) + (d.held ?? 0) + (d.blocked ?? 0) : 0;

  const payload = useMemo(() => payloadFrom(form), [form]);
  const least = minBookingAmount(
    Object.fromEntries(
      Object.entries(payload.prices).filter(
        ([, v]) => v != null && !Number.isNaN(v),
      ),
    ),
    { commissionBps, commissionFixed },
  );
  const preview = travellerLine(payload);

  async function save(e) {
    e.preventDefault();
    const checked = checkOffer(payload, {
      commissionBps,
      commissionFixed,
      today: today(),
      committed,
    });
    if (checked.problems) {
      setProblems(checked.problems);
      return;
    }
    setProblems(null);
    setBusy(true);
    try {
      if (editor.mode === "add") {
        await call(
          `/api/partner/assignments/${assignmentId}/departures`,
          "POST",
          payload,
        );
        onSaved("Sent to YaadiGo. It goes on sale once approved.");
      } else {
        const out = await call(
          `/api/partner/assignments/${assignmentId}/departures/${d.id}`,
          "PATCH",
          payload,
        );
        const parts = [];
        if (out.applied?.length) parts.push("Seats updated now.");
        if (out.review?.length)
          parts.push("New dates or prices sent to YaadiGo for review.");
        onSaved(parts.join(" ") || "Nothing changed.");
      }
    } catch (err) {
      setProblems([err.message]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-surface="partner"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-accent-deep/20 backdrop-blur-[2px] sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-title"
    >
      <form
        onSubmit={save}
        className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-card shadow-xl sm:max-h-none sm:max-w-[440px] sm:rounded-none"
      >
        <div className="flex items-center justify-between border-b border-paper-line px-5 py-3.5">
          <h3
            id="editor-title"
            className="text-[15px] font-semibold text-paper-text"
          >
            {editor.mode === "add"
              ? "Add a date"
              : `Edit ${dateRange(d.start, d.end).split(" · ")[0]}`}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[12.5px] font-medium text-paper-text-faint hover:text-paper-text"
          >
            Close
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" htmlFor="o-start">
              <input
                id="o-start"
                type="date"
                min={today()}
                value={form.start}
                onChange={set("start")}
                className={input}
                required
              />
            </Field>
            <Field label="Ends" htmlFor="o-end">
              <input
                id="o-end"
                type="date"
                min={form.start || today()}
                value={form.end}
                onChange={set("end")}
                className={input}
                required
              />
            </Field>
          </div>

          <div>
            <p className="mb-1 text-[12px] font-medium text-paper-text-muted">
              Price per person
            </p>
            <div className="grid grid-cols-3 gap-2">
              {SHARING_KINDS.map((k) => (
                <label key={k.id} className="block">
                  <span className="mb-1 block text-[11px] text-paper-text-faint">
                    {k.short}
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="₹"
                    value={form[k.id]}
                    onChange={set(k.id)}
                    className={input}
                    aria-label={`${k.label} price`}
                  />
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11.5px] text-paper-text-faint">
              Leave a box empty if you don&apos;t offer that room type.
            </p>
          </div>

          <Field
            label="Booking amount"
            htmlFor="o-book"
            hint={
              least
                ? `At least ${formatRupees(least)} for these prices. YaadiGo holds it until the trip ends.`
                : "What a traveller pays to book. YaadiGo holds it until the trip ends."
            }
          >
            <input
              id="o-book"
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="₹"
              value={form.bookingAmount}
              onChange={set("bookingAmount")}
              className={input}
            />
          </Field>

          <div>
            <p className="mb-1.5 text-[12px] font-medium text-paper-text-muted">
              Payment and cancellation
            </p>
            <div className="space-y-1.5">
              {POLICY_TEMPLATES.map((p) => {
                const on = form.policy === p.id;
                return (
                  <label
                    key={p.id}
                    className={`block cursor-pointer rounded-lg border px-3 py-2.5 transition-colors ${on ? "border-accent bg-accent-soft/50" : "border-paper-line hover:border-paper-line-strong"}`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="policy"
                        value={p.id}
                        checked={on}
                        onChange={set("policy")}
                        className="accent-[var(--color-accent)]"
                      />
                      <span className="text-[13px] font-semibold text-paper-text">
                        {p.label}
                      </span>
                      <span className="truncate text-[11.5px] text-paper-text-faint">
                        {p.pitch}
                      </span>
                    </span>
                    {on && (
                      <ul className="mt-1.5 space-y-0.5 pl-6">
                        {policyLines(p).map((line) => (
                          <li
                            key={line}
                            className="text-[11.5px] text-paper-text-muted"
                          >
                            {line}
                          </li>
                        ))}
                      </ul>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field
              label="Places in total"
              htmlFor="o-cap"
              hint={committed ? `${committed} already taken` : null}
            >
              <input
                id="o-cap"
                type="number"
                inputMode="numeric"
                min={1}
                value={form.capacity}
                onChange={set("capacity")}
                className={input}
              />
            </Field>
            <Field label="Places for YaadiGo" htmlFor="o-yg">
              <input
                id="o-yg"
                type="number"
                inputMode="numeric"
                min={0}
                value={form.yaadigoSeats}
                onChange={set("yaadigoSeats")}
                className={input}
              />
            </Field>
            <Field label="Runs with at least" htmlFor="o-min" hint="travellers">
              <input
                id="o-min"
                type="number"
                inputMode="numeric"
                min={0}
                value={form.minToRun}
                onChange={set("minToRun")}
                className={input}
              />
            </Field>
            <Field
              label="Close bookings"
              htmlFor="o-cut"
              hint="days before the start"
            >
              <input
                id="o-cut"
                type="number"
                inputMode="numeric"
                min={1}
                value={form.cutoffDays}
                onChange={set("cutoffDays")}
                className={input}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Trip Captain" htmlFor="o-cap" hint="who travels with this group">
              <input id="o-cap" maxLength={60} value={form.captainName} onChange={set("captainName")} className={input} />
            </Field>
            <Field label="About the captain" htmlFor="o-cap-about" hint="optional, one line">
              <input id="o-cap-about" maxLength={200} value={form.captainAbout} onChange={set("captainAbout")} className={input} />
            </Field>
          </div>

          {preview && (
            <div className="rounded-lg bg-accent-soft/60 px-3 py-2.5">
              <p className="text-[11px] font-medium text-accent-deep/70">
                Travellers will read
              </p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-accent-deep">
                {preview}
              </p>
            </div>
          )}
        </div>

        <div className="border-t border-paper-line px-5 py-3.5">
          {problems && (
            <ul className="mb-2.5 space-y-1" role="alert">
              {problems.map((p) => (
                <li key={p} className="text-[12.5px] font-medium text-flare">
                  {p}
                </li>
              ))}
            </ul>
          )}
          <button
            type="submit"
            disabled={busy}
            className="h-10 w-full rounded-full bg-accent text-[13px] font-semibold text-white hover:bg-accent-deep disabled:opacity-50"
          >
            {busy
              ? "Sending…"
              : editor.mode === "add"
                ? "Send for review"
                : "Save"}
          </button>
          <p className="mt-2 text-center text-[11.5px] text-paper-text-faint">
            {editor.mode === "add"
              ? "YaadiGo checks new dates before they go on sale."
              : "Seats change at once. Dates, prices and policy go to YaadiGo first."}
          </p>
        </div>
      </form>
    </div>
  );
}
