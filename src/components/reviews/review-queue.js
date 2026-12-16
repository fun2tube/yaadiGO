"use client";

import { useState } from "react";

const TONE = { pending: "bg-sun-soft text-warn", approved: "bg-accent-soft text-accent-deep", hidden: "bg-paper-dim text-paper-text-muted" };

/** Admin → Reviews: read, then approve or hide. */
export default function ReviewQueue({ initial, canWrite }) {
  const [list, setList] = useState(initial);
  const [error, setError] = useState("");

  async function set(id, status) {
    setError("");
    const res = await fetch("/api/admin/reviews", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.message ?? "That didn't save.");
    setList((all) => all.map((r) => (r.id === id ? data.review : r)));
  }

  if (!list.length) return <p className="rounded-2xl border border-paper-line bg-card px-4 py-3 text-[13px] text-paper-text-muted">No reviews yet. Travellers can write one from their ticket once their trip is over.</p>;
  return (
    <>
      {error && <p className="mb-2 text-[12.5px] font-semibold text-danger">{error}</p>}
      <ul className="space-y-2">
        {list.map((r) => (
          <li key={r.id} className="rounded-2xl border border-paper-line bg-card p-4">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="text-[15px] text-[#ffb21f]">{"★".repeat(r.rating)}<span className="text-paper-line-strong">{"★".repeat(5 - r.rating)}</span></span>
              <span className="font-semibold text-paper-text">{r.name}</span>
              <span className="text-paper-text-muted">{r.tripTitle} · {r.departureStart}</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${TONE[r.status]}`}>{r.status}</span>
            </div>
            <p className="mt-2 text-[13.5px] leading-relaxed text-paper-text">{r.text}</p>
            {canWrite && (
              <div className="mt-2 flex gap-3 text-[12.5px] font-bold">
                {r.status !== "approved" && <button onClick={() => set(r.id, "approved")} className="text-accent-deep">Approve</button>}
                {r.status !== "hidden" && <button onClick={() => set(r.id, "hidden")} className="text-paper-text-faint hover:text-danger">Hide</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
