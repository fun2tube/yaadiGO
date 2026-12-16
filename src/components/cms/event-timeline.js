import { NOTIFICATION_EVENTS } from "@/lib/crm/schema";

// Plain words for the events that carry no notification title.
const EXTRA = {
  "lead.call": "Call logged",
  "lead.note": "Note added",
  "lead.assigned": "Lead assigned",
  "lead.followup": "Follow-up set",
};

export const eventLabel = (type) =>
  NOTIFICATION_EVENTS[type]?.title ?? EXTRA[type] ?? String(type ?? "").replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

const when = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** A history list: date, what happened, and its one-line summary. */
export default function EventTimeline({ events, title = "History" }) {
  if (!events?.length) return null;
  return (
    <section className="mt-6">
      <h2 className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-paper-text-faint">{title}</h2>
      <ul className="mt-2 flex flex-col gap-1.5">
        {events.map((e) => (
          <li key={e.id} className="flex gap-3 text-[12px]">
            <span className="w-[56px] shrink-0 font-mono text-[10px] text-paper-text-faint">{when(e.at)}</span>
            <span className="min-w-0 text-paper-text-muted">
              <strong className="font-semibold text-paper-text">{eventLabel(e.type)}</strong>
              {e.payload?.summary ? ` · ${e.payload.summary}` : ""}
              {e.actorName ? <span className="text-paper-text-faint"> · {e.actorName}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
