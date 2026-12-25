"use client";

import { useState } from "react";
import { getImage } from "@/lib/media";
import { ImageField } from "@/components/cms/media-picker";
import { Gallery } from "@/components/cms/quote-presentation";
import { addDayAfter, dayLabel, lastDay, moveDayUp, removeDay, uncovered } from "@/lib/crm/quote-trips";

/**
 * The day-by-day and the photos, as this customer will see them.
 *
 * Nothing in the builder showed or changed the plan before: it arrived from
 * the AI or a trip and went to the customer unread.
 */

const field =
  "w-full rounded-lg border border-paper-line-strong bg-paper px-3 py-2 text-[13.5px] outline-none focus:border-accent";
const label = "font-mono text-[9.5px] uppercase tracking-[0.1em] text-paper-text-faint";
const link = "text-[12.5px] font-bold text-accent-deep";
const SLOTS = [["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]];

const srcOf = (photo) => photo?.url || photo?.imageUrl || getImage(photo?.id ?? photo?.imageId)?.src || null;

function DayRow({ day, index, near, open, onToggle, onChange, onRemove, onUp, onAdd }) {
  const src = srcOf(day);
  return (
    <li className="rounded-xl border border-paper-line bg-paper-dim">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" loading="lazy" className="h-10 w-14 shrink-0 rounded-md object-cover" />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-accent-deep">Day {dayLabel(day)}</span>
          <span className="block truncate text-[13.5px] font-semibold text-paper-text">{day.title || "Not written yet"}</span>
        </span>
        <span aria-hidden="true" className={`text-[18px] text-paper-text-faint ${open ? "rotate-45" : ""}`}>+</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2.5 border-t border-paper-line px-3 py-3">
          <label className="flex flex-col gap-1">
            <span className={label}>Title</span>
            <input value={day.title ?? ""} maxLength={160} onChange={(e) => onChange({ title: e.target.value })} placeholder="Srinagar to Gulmarg" className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={label}>What happens</span>
            <textarea value={day.summary ?? ""} maxLength={1500} rows={3} onChange={(e) => onChange({ summary: e.target.value })} className={`${field} resize-y`} />
          </label>
          {SLOTS.filter(([key]) => typeof day[key] === "string").map(([key, name]) => (
            <label key={key} className="flex flex-col gap-1">
              <span className={label}>{name}</span>
              <textarea value={day[key]} maxLength={1500} rows={2} onChange={(e) => onChange({ [key]: e.target.value })} className={`${field} resize-y`} />
            </label>
          ))}
          <ImageField
            value={day.imageId || day.imageUrl ? { id: day.imageId ?? null, url: day.imageUrl ?? null, alt: day.title ?? "" } : null}
            onChange={(v) => onChange({ imageId: v?.id ?? null, imageUrl: v?.url ?? null })}
            near={`${day.title ?? ""} ${near}`}
            label="Photo for this day"
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1">
            <button type="button" onClick={onAdd} className={link}>+ Add a day after this</button>
            {index > 0 && <button type="button" onClick={onUp} className={link}>Move up</button>}
            <button type="button" onClick={onRemove} className="text-[12.5px] font-bold text-paper-text-faint hover:text-danger">Remove this day</button>
          </div>
        </div>
      )}
    </li>
  );
}

export default function QuotePlan({ days, onDays, durationDays, cover, onCover, photos, onPhotos, near }) {
  const [open, setOpen] = useState(null);
  const planned = lastDay(days);
  const total = Number(durationDays) || 0;
  const empty = planned ? uncovered(days.filter((d) => [d.title, d.summary, d.morning].some((t) => String(t ?? "").trim())), total) : [];

  return (
    <section className="rounded-2xl border border-paper-line bg-card p-4" aria-label="Day by day and photos">
      <h2 className="text-[14px] font-bold text-paper-text">Day by day and photos</h2>

      <div className="mt-3">
        <p className={`${label} mb-1.5`}>Cover photo</p>
        <ImageField value={cover} onChange={onCover} near={near} label="Cover photo" />
      </div>

      {(empty.length > 0 || (total > 0 && planned > total)) && (
        <p className="mt-3 rounded-lg bg-warn/10 px-3 py-2 text-[12.5px] text-paper-text">
          {empty.length > 0
            ? `Nothing is written for ${empty.length === 1 ? "day" : "days"} ${empty.join(", ")}. Add ${empty.length === 1 ? "it" : "them"}, or change Days from ${total}.`
            : `The plan covers ${planned} days and Days says ${total}. Change one so they match.`}
        </p>
      )}

      {days.length > 0 ? (
        <ol className="mt-3 flex flex-col gap-2">
          {days.map((day, i) => (
            <DayRow
              key={i}
              day={day}
              index={i}
              near={near}
              open={open === i}
              onToggle={() => setOpen(open === i ? null : i)}
              onChange={(patch) => onDays(days.map((d, x) => (x === i ? { ...d, ...patch } : d)))}
              onRemove={() => {
                onDays(removeDay(days, i));
                setOpen(null);
              }}
              onUp={() => {
                onDays(moveDayUp(days, i));
                setOpen(i - 1);
              }}
              onAdd={() => {
                onDays(addDayAfter(days, i));
                setOpen(i + 1);
              }}
            />
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-[12.5px] text-paper-text-muted">No days yet. Start from a trip above, or write them here.</p>
      )}
      <button
        type="button"
        onClick={() => {
          onDays(addDayAfter(days, days.length - 1));
          setOpen(days.length);
        }}
        className={`mt-2.5 ${link}`}
      >
        + Add day {planned + 1}
      </button>

      <div className="mt-4 border-t border-paper-line pt-3">
        <p className={`${label} mb-1.5`}>More photos of the trip</p>
        <Gallery images={photos} onChange={onPhotos} near={near} category="all" max={12} />
      </div>
    </section>
  );
}
