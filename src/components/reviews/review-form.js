"use client";

import { useState } from "react";

/** "How was it?" on the ticket of a trip that has ended. */
export default function ReviewForm({ token, existing }) {
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [text, setText] = useState(existing?.text ?? "");
  const [state, setState] = useState(existing ? "sent" : "idle");
  const [message, setMessage] = useState("");

  async function send(event) {
    event.preventDefault();
    setState("busy");
    setMessage("");
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, rating, text }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return setState("sent");
    setState("idle");
    setMessage(data.message ?? "That didn't send. Try again.");
  }

  if (state === "sent")
    return (
      <div className="rounded-2xl bg-accent-soft px-4 py-3 text-[13.5px] text-accent-deep">
        Thanks for the review. It shows on the trip page once the team has read it.{" "}
        <button type="button" onClick={() => setState("idle")} className="font-bold underline">
          Edit
        </button>
      </div>
    );

  return (
    <form onSubmit={send} className="rounded-2xl border border-paper-line bg-card p-4">
      <p className="font-display text-[17px] font-bold text-paper-text">How was the trip?</p>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)}
            className={`text-[28px] leading-none ${n <= rating ? "text-[#ffb21f]" : "text-paper-line-strong"}`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        maxLength={1200}
        placeholder="The group, the stays, the food, the guide…"
        className="mt-3 w-full rounded-xl border border-paper-line-strong bg-white p-3 text-[16px] sm:text-[14px]"
      />
      {message && <p className="mt-1 text-[12.5px] font-semibold text-danger">{message}</p>}
      <button disabled={state === "busy" || !rating} className="mt-2 rounded-full bg-[#ffb21f] px-5 py-2.5 text-[14px] font-extrabold text-[#00390a] disabled:opacity-50">
        {state === "busy" ? "Sending…" : "Send review"}
      </button>
    </form>
  );
}
