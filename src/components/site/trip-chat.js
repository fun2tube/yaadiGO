"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Ticket from "@/components/site/ticket";
import { submitEnquiry } from "@/app/actions/enquiry";
import { useConcierge } from "@/components/concierge/concierge-provider";
import {
  parseAsk,
  placeIndex,
  mergeAsk,
  hasAnything,
  matchTrips,
  describeAsk,
  nextLeadStep,
  readLeadAnswer,
  leadFromAsk,
} from "@/lib/site/trip-chat";

/**
 * Yaadi, the trip chat. The front door of the site.
 *
 * Type what you want in your own words. If a live departure fits, it comes
 * back as tickets you can tap straight into booking. If nothing fits, it says
 * so plainly and asks the four or five things a travel expert needs, then
 * files a custom-trip lead in admin (the same path as the enquiry forms, so
 * the desk, the lead rules and the notifications all apply).
 *
 * Works with no AI key: lib/site/trip-chat.js does the understanding. Open
 * questions go to the Yaadi assistant (lib/concierge) on a tap, never by guess.
 */

const START_CHIPS = ["Weekend trip", "Mountains in Jan", "Beach under ₹15k", "Plan a custom trip"];
const AFTER_RESULTS = ["Another month", "Plan a custom trip", "Start over"];

const PLAN = /^(plan a custom trip|yes, plan it|plan it for me)$/i;
const RESET = /^(start over|reset)$/i;
const ALL = /^(show all trips|show me everything)$/i;
const ASK_YAADI = /^ask yaadi/i;

function greeting() {
  return {
    from: "bot",
    text: "Hey! Where are we going? Tell me a place, a month, a budget, or all three.",
    chips: START_CHIPS,
  };
}

export default function TripChat({ trips, destinations, variant = "hero", initialQuery = "" }) {
  const places = useMemo(() => placeIndex(trips, destinations), [trips, destinations]);
  const [messages, setMessages] = useState([greeting()]);
  const [ask, setAsk] = useState({});
  const [mode, setMode] = useState("search"); // search | lead | sending | done
  const [lead, setLead] = useState(null);
  const [lastSearch, setLastSearch] = useState("");
  const [draft, setDraft] = useState("");
  const listRef = useRef(null);
  const started = useRef(false);
  const concierge = useConcierge();

  useEffect(() => {
    const el = listRef.current;
    if (el && messages.length > 1) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const say = (...msgs) => setMessages((m) => [...m.map((x) => ({ ...x, chips: undefined })), ...msgs]);

  function resultsMessage(found, label) {
    const shown = found.slice(0, 6);
    return {
      from: "bot",
      text: label,
      results: shown.map(({ trip, departures }) => ({ trip, departure: departures[0], more: departures.length - 1 })),
      chips: AFTER_RESULTS,
    };
  }

  function startLead(seed, me) {
    const next = nextLeadStep(seed);
    setLead(seed);
    setMode("lead");
    say(
      ...(me ? [me] : []),
      {
        from: "bot",
        text: `I'll get a local expert to plan it around you. ${next ? next.ask : ""}`.trim(),
        chips: next?.chips,
      }
    );
  }

  async function sendLead(done, transcript) {
    setMode("sending");
    const fd = new FormData();
    fd.set("name", done.name);
    fd.set("phone", done.phone);
    fd.set("destination", String(done.place || "Not sure yet"));
    fd.set("dates", String(done.month || ""));
    if (Number.isFinite(done.people)) fd.set("groupSize", String(done.people));
    fd.set("source", "trip-chat");
    fd.set(
      "message",
      [
        "CUSTOM TRIP from the website chat",
        `Where: ${done.place || "not said"}`,
        `When: ${done.month || "not said"}`,
        `People: ${done.people ?? "not said"}`,
        `Budget: ${done.budget || "not said"}`,
        "",
        "What they typed:",
        ...transcript.map((t) => `- ${t}`),
      ].join("\n").slice(0, 1900)
    );
    try {
      const res = await submitEnquiry({ status: "idle" }, fd);
      if (res?.status === "success") {
        setMode("done");
        say({
          from: "bot",
          kind: "done",
          text: `Done, ${done.name.split(" ")[0]}! A YaadiGo expert will call or WhatsApp you on ${done.phone} with a plan. Nothing to pay until you like it.`,
          chips: ["Show all trips", "Start over"],
        });
        return;
      }
      setMode("lead");
      setLead({ ...done, phone: null });
      say({ from: "bot", text: res?.errors?.phone || res?.message || "That didn't go through. Can you send your number again?" });
    } catch {
      setMode("lead");
      setLead({ ...done, phone: null });
      say({ from: "bot", text: "That didn't go through. Can you send your number again?" });
    }
  }

  function handle(raw) {
    const text = raw.trim();
    if (!text || mode === "sending") return;
    const me = { from: "me", text };

    if (RESET.test(text)) {
      setAsk({});
      setMode("search");
      setLead(null);
      setMessages([me, greeting()]);
      return;
    }
    if (ASK_YAADI.test(text)) {
      say(me, { from: "bot", text: "Opening Yaadi, our assistant, for that one." });
      concierge.openPanel();
      if (lastSearch) concierge.send(lastSearch);
      return;
    }
    if (ALL.test(text)) {
      setMode("search");
      const found = matchTrips(trips, {});
      say(me, resultsMessage(found, `Every trip with open seats, soonest first.`));
      return;
    }
    if (/^another month$/i.test(text)) {
      const now = new Date();
      const months = [1, 2, 3, 4].map((k) =>
        new Date(now.getFullYear(), now.getMonth() + k, 1).toLocaleString("en-IN", { month: "long" })
      );
      setMode("search");
      say(me, { from: "bot", text: "Which month?", chips: months });
      return;
    }
    if (PLAN.test(text)) {
      startLead(leadFromAsk(ask), me);
      return;
    }

    if (mode === "lead" && lead) {
      const step = nextLeadStep(lead);
      const value = readLeadAnswer(step.key, text, { places });
      if (value === null) {
        say(me, {
          from: "bot",
          text: step.key === "phone" ? "That number looks short. A 10-digit mobile number, please." : step.ask,
          chips: step.chips,
        });
        return;
      }
      const updated = { ...lead, [step.key]: value };
      setLead(updated);
      const next = nextLeadStep(updated);
      if (next) {
        say(me, { from: "bot", text: next.ask, chips: next.chips });
        return;
      }
      say(me, { from: "bot", text: "Sending this to the travel desk…" });
      const typed = [...messages.filter((m) => m.from === "me").map((m) => m.text), text];
      sendLead(updated, typed);
      return;
    }

    // Search.
    const parsed = parseAsk(text, { places });
    if (!hasAnything(parsed) && !parsed.people) {
      say(me, {
        from: "bot",
        text: "Tell me a place, a month or a budget, like “Goa in Jan under 15k”. Or ask Yaadi anything.",
        chips: ["Show all trips", "Plan a custom trip", "Ask Yaadi anything"],
      });
      setLastSearch(text);
      return;
    }
    const fresh = parsed.place || parsed.placeSlugs.length || parsed.theme || parsed.weekend;
    const nextAsk = fresh ? mergeAsk({ people: ask.people, budget: ask.budget }, parsed) : mergeAsk(ask, parsed);
    setAsk(nextAsk);
    setLastSearch(text);

    const found = matchTrips(trips, nextAsk);
    const label = describeAsk(nextAsk);
    if (found.length) {
      say(
        me,
        resultsMessage(
          found,
          found.length === 1
            ? `One trip fits ${label}. Tap it to pick your seat.`
            : `${found.length} trips fit ${label}. Tap one to pick your seat.`
        )
      );
      return;
    }

    // Nothing fits: say why, show the closest open trips, offer a custom plan.
    const loose = matchTrips(trips, { placeSlugs: nextAsk.placeSlugs ?? [], theme: nextAsk.theme, weekend: nextAsk.weekend });
    const why = nextAsk.place && !nextAsk.placeSlugs?.length
      ? `We don't run a group trip to ${nextAsk.place} yet.`
      : `No open date fits ${label} right now.`;
    say(me, {
      from: "bot",
      text: `${why} ${loose.length ? "Closest I have:" : ""}`.trim(),
      results: loose.slice(0, 4).map(({ trip, departures }) => ({ trip, departure: departures[0], more: departures.length - 1 })),
    });
    setMessages((m) => [
      ...m,
      {
        from: "bot",
        text: "Want a local expert to plan it for your dates instead? It takes a few quick answers.",
        chips: ["Yes, plan it", "Show all trips", "Start over"],
        custom: nextAsk.customSlug ?? null,
      },
    ]);
  }

  // A search handed over from the home page's quick box or a link (?q=).
  useEffect(() => {
    if (initialQuery && !started.current) {
      started.current = true;
      handle(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on arrival
  }, [initialQuery]);

  const submit = (e) => {
    e.preventDefault();
    handle(draft);
    setDraft("");
  };

  const tall = variant === "page";
  const placeholder =
    mode === "lead" && lead ? nextLeadStep(lead)?.key === "phone" ? "10-digit mobile number" : "Type your answer" : "Goa in Jan for 4 under 15k";

  return (
    <div
      id="chat"
      className={`flex flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_24px_60px_-30px_rgb(0_57_10/0.55)] ring-1 ring-[#00390a]/10 ${
        tall ? "h-full min-h-0" : ""
      }`}
    >
      <div className="flex items-center gap-3 border-b border-[#00390a]/8 px-4 py-3">
        <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#ffb21f] font-display text-[18px] font-extrabold text-[#00390a]">
          Y
          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#0b6b25]" />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="font-display text-[15px] font-bold text-[#13221a]">Yaadi</p>
          <p className="text-[12px] text-[#4d5a51]">Finds live trips in seconds, or plans one for you</p>
        </div>
        {messages.length > 1 && (
          <button type="button" onClick={() => handle("Start over")} className="rounded-full px-3 py-1.5 text-[12px] font-semibold text-[#0b6b25] hover:bg-[#e3f3e6]">
            Start over
          </button>
        )}
      </div>

      <div
        ref={listRef}
        aria-live="polite"
        className={`flex flex-col gap-3 overflow-y-auto bg-[#f7f5ef] px-3.5 py-4 ${tall ? "min-h-0 flex-1" : "max-h-[420px] min-h-[220px]"}`}
      >
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.from === "me" ? "items-end" : "items-start"}`}>
            <p
              className={`max-w-[86%] whitespace-pre-line rounded-[20px] px-3.5 py-2.5 text-[14.5px] leading-snug ${
                m.from === "me"
                  ? "rounded-br-md bg-[#0b6b25] text-white"
                  : m.kind === "done"
                    ? "rounded-bl-md bg-[#ffb21f] font-semibold text-[#00390a]"
                    : "rounded-bl-md bg-white text-[#13221a] ring-1 ring-[#00390a]/8"
              }`}
            >
              {m.text}
            </p>
            {m.results?.length > 0 && (
              <div className="-mx-3.5 mt-2.5 flex w-[calc(100%+1.75rem)] snap-x gap-2.5 overflow-x-auto px-3.5 pb-1 [scrollbar-width:none]">
                {m.results.map((r) => (
                  <Ticket key={r.trip.slug} trip={r.trip} departure={r.departure} more={r.more} compact className="snap-start" />
                ))}
              </div>
            )}
            {m.custom && (
              <Link href={`/customized-tours/${m.custom}`} className="mt-2 text-[12.5px] font-semibold text-[#0b6b25] underline underline-offset-2">
                See the trip we plan there
              </Link>
            )}
            {m.chips?.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {m.chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handle(c)}
                    className="rounded-full bg-white px-3.5 py-2 text-[13px] font-semibold text-[#00390a] ring-1 ring-[#00390a]/15 transition-colors hover:bg-[#e3f3e6] active:scale-95"
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={submit} className="flex items-center gap-2 border-t border-[#00390a]/8 bg-white p-2.5">
        <label htmlFor={`chat-input-${variant}`} className="sr-only">
          Message Yaadi
        </label>
        <input
          id={`chat-input-${variant}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          inputMode={mode === "lead" && lead && nextLeadStep(lead)?.key === "phone" ? "tel" : "text"}
          autoComplete="off"
          disabled={mode === "sending"}
          className="h-12 min-w-0 flex-1 rounded-full bg-[#f7f5ef] px-4 text-[15px] text-[#13221a] outline-none ring-[#0b6b25] placeholder:text-[#677169] focus:ring-2"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={!draft.trim() || mode === "sending"}
          className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-[#0b6b25] text-white transition-transform active:scale-90 disabled:opacity-40"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>
    </div>
  );
}
