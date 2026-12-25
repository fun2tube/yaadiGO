"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * The trip side of a booking, for whoever is on it: when they travel, that
 * they have left or are back, and the desk's notes. A custom trip's date is
 * often agreed after the quotation, and there was nowhere to put it.
 */

const on = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export default function TripDesk({ booking, canEdit }) {
  const router = useRouter();
  const [date, setDate] = useState(booking.departureStart?.slice(0, 10) ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const closed = ["cancelled", "completed"].includes(booking.status);
  // A group date belongs to the batch, so it is changed under Departures.
  const ownDate = !booking.departureId;
  const unset = ownDate && !booking.departureStart;
  const sold = ["confirmed", "part-paid", "paid", "in-progress"].includes(booking.status);

  async function send(what, body) {
    setBusy(what);
    setError(null);
    try {
      const res = await fetch("/api/admin/bookings/trip", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: booking.id, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "That didn't save. Try again.");
        return;
      }
      if (what === "note") setNote("");
      router.refresh();
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const notes = [...(booking.notes ?? [])].reverse();
  const input = "h-11 min-w-0 flex-1 rounded-xl border border-paper-line-strong bg-paper px-3 text-[14px] text-paper-text outline-none focus:border-accent";
  const quiet = "h-11 shrink-0 rounded-xl border border-paper-line-strong px-4 text-[13px] font-bold text-paper-text disabled:opacity-40";

  return (
    <section className={`mt-4 rounded-2xl border bg-card p-4 ${unset && !closed ? "border-warn/50" : "border-paper-line"}`}>
      <h2 className="text-[14px] font-bold text-paper-text">Travel and notes</h2>

      <p className="mt-1 text-[13.5px] text-paper-text-muted">
        {unset ? "No travel date yet." : `Travels ${booking.departureLabel ?? booking.departureStart}`}
      </p>
      {canEdit && ownDate && !closed && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send("date", { departureStart: date });
          }}
          className="mt-2 flex gap-2"
        >
          <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} aria-label="Travel date" className={input} />
          <button type="submit" disabled={Boolean(busy) || !date || date === booking.departureStart?.slice(0, 10)} className={quiet}>
            {busy === "date" ? "Saving…" : unset ? "Set date" : "Change date"}
          </button>
        </form>
      )}

      {canEdit && sold && (
        <div className="mt-3 flex flex-wrap gap-2">
          {booking.status !== "in-progress" && (
            <button type="button" disabled={Boolean(busy)} onClick={() => send("status", { status: "in-progress" })} className={quiet}>
              They have left
            </button>
          )}
          <button type="button" disabled={Boolean(busy)} onClick={() => send("status", { status: "completed" })} className={quiet}>
            Trip finished
          </button>
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim()) send("note", { note: note.trim() });
          }}
          className="mt-3 flex gap-2"
        >
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note" aria-label="Add a note" maxLength={1900} className={input} />
          <button type="submit" disabled={Boolean(busy) || !note.trim()} className={quiet}>
            {busy === "note" ? "Saving…" : "Save"}
          </button>
        </form>
      )}
      {error && <p className="mt-2 text-[13px] font-semibold text-danger">{error}</p>}

      {notes.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2 border-t border-paper-line pt-3">
          {notes.map((entry, i) => (
            <li key={`${entry.at}-${i}`} className="text-[13px] leading-relaxed text-paper-text">
              <span className="text-paper-text-faint">{on(entry.at)}</span> {entry.body}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
