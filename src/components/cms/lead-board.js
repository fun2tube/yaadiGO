"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LEAD_STAGES, LOST_REASONS, TONE_CLASSES, money } from "@/lib/crm/schema";

const shortDue = (iso) => {
  if (!iso) return null;
  const days = Math.round((new Date(iso) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days < 0) return { text: `${-days}d overdue`, cls: "text-danger" };
  if (days === 0) return { text: "today", cls: "text-accent-deep" };
  return { text: new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), cls: "text-paper-text-muted" };
};

/**
 * Leads as columns by stage. Drag a card to another column on a computer, or
 * pick the stage on the card on a phone. Lost asks why, as the list does.
 */
export default function LeadBoard({ leads }) {
  const router = useRouter();
  const [moving, setMoving] = useState(null);
  const [lost, setLost] = useState(null); // lead id waiting for a reason
  const [error, setError] = useState(null);
  const [over, setOver] = useState(null);

  async function move(id, status, lostReason) {
    if (status === "lost" && !lostReason) {
      setLost(id);
      return;
    }
    setMoving(id);
    setError(null);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, status, lostReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't move. Try again.");
      setLost(null);
      router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setMoving(null);
    }
  }

  const byStage = new Map(LEAD_STAGES.map((s) => [s.value, []]));
  for (const lead of leads) byStage.get(lead.status ?? "new")?.push(lead);

  return (
    <>
      {error ? <p className="mb-2 text-[12.5px] text-danger">{error}</p> : null}
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3">
        {LEAD_STAGES.map((stage) => {
          const cards = byStage.get(stage.value);
          const value = cards.reduce((s, l) => s + (Number(l.value) || 0), 0);
          return (
            <section
              key={stage.value}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(stage.value);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = e.dataTransfer.getData("text/plain");
                const from = leads.find((l) => l.id === id);
                if (from && (from.status ?? "new") !== stage.value) move(id, stage.value);
              }}
              className={`w-[260px] shrink-0 snap-start rounded-2xl border p-2 ${over === stage.value ? "border-accent bg-accent/5" : "border-paper-line bg-paper-dim/60"}`}
            >
              <header className="flex items-baseline justify-between px-1.5 pb-2 pt-1">
                <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${TONE_CLASSES[stage.tone]}`}>{stage.label}</span>
                <span className="font-mono text-[10.5px] text-paper-text-faint">
                  {cards.length}
                  {value > 0 ? ` · ${money(value)}` : ""}
                </span>
              </header>
              <div className="flex flex-col gap-1.5">
                {cards.map((lead) => {
                  const due = shortDue(lead.followUpAt);
                  return (
                    <article
                      key={lead.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", lead.id)}
                      className={`rounded-xl border border-paper-line bg-card px-3 py-2.5 ${moving === lead.id ? "opacity-50" : ""}`}
                    >
                      <Link href={`/admin/leads/${lead.id}`} className="block text-[13.5px] font-bold text-paper-text hover:underline">
                        {lead.name}
                      </Link>
                      <p className="mt-0.5 truncate font-mono text-[10.5px] text-paper-text-faint">
                        {[lead.destination, lead.dates].filter(Boolean).join(" · ") || "No trip yet"}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className={`font-mono text-[10.5px] font-bold ${due ? due.cls : "text-warn"}`}>{due ? due.text : "no follow-up"}</span>
                        <select
                          aria-label={`Move ${lead.name}`}
                          value={lead.status ?? "new"}
                          disabled={moving === lead.id}
                          onChange={(e) => move(lead.id, e.target.value)}
                          className="h-7 rounded-lg border border-paper-line bg-card px-1.5 text-[11.5px]"
                        >
                          {LEAD_STAGES.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {lost === lead.id ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {LOST_REASONS.map((r) => (
                            <button
                              key={r}
                              type="button"
                              onClick={() => move(lead.id, "lost", r)}
                              className="rounded-lg border border-paper-line px-2 py-1 text-[11px] hover:border-danger"
                            >
                              {r}
                            </button>
                          ))}
                          <button type="button" onClick={() => setLost(null)} className="px-2 py-1 text-[11px] text-paper-text-muted">
                            Cancel
                          </button>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
