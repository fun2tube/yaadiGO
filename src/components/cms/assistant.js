"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SparkleIcon, WhatsAppIcon } from "@/components/icons";
import { whatsappTo } from "@/lib/crm/messages";
import { createVoice, meansSave, speaksHindi } from "@/lib/assistant/voice";
import { leaveQuoteAsk } from "@/lib/assistant/quote-ask";
import { ASSISTANT_EVENT } from "@/components/cms/assistant-button";

const LOOKING = {
  work_today: "Checking today's work",
  find_leads: "Finding the lead",
  read_lead: "Reading the lead",
  my_results: "Checking your results",
  team_results: "Checking the team's work",
  business_report: "Reading the reports",
  website_traffic: "Checking website traffic",
  desk_jobs: "Checking bookings and departures",
  propose_call_update: "Filling in the entry",
  propose_new_lead: "Filling in the lead",
  find_quotations: "Finding the quotation",
  draft_quotation: "Opening the quotation",
  propose_trip_from_quotation: "Preparing the trip",
  open_page: "Opening it",
};

const newQuote = (leadId) => `/admin/quotations/new?lead=${encodeURIComponent(leadId)}&draft=1&t=${Date.now()}`;

// Above the phone's tab bar, clear of the page.
const CORNER = "fixed right-4 z-40 lg:right-6";
const LOW = "bottom-[calc(env(safe-area-inset-bottom)+84px)] lg:bottom-6";
// The quotation builder and the trip editor keep their own bar there, with Save in it.
const ABOVE_BAR = "bottom-[calc(env(safe-area-inset-bottom)+194px)] lg:bottom-28";

/** The cards: where each is saved, and what it says. */
const CARDS = {
  call: { url: "/api/admin/assistant/apply", button: "Save to CRM", saved: "Saved to the CRM", retry: "check the lead" },
  lead: { url: "/api/admin/assistant/lead", button: "Add this lead", saved: "Lead added", retry: "check Leads" },
  trip: { url: "/api/admin/trips/from-quotation", button: "Make the trip draft", saved: "Draft trip made", retry: "check Trips" },
};
const cardOf = (proposal) => CARDS[proposal.kind] ?? CARDS.call;

const VOICES = [
  { code: "hi-IN", label: "हिं", name: "Hindi" },
  { code: "en-IN", label: "EN", name: "English" },
];

const PROBLEMS = {
  unsupported: "This browser can't take voice here. Use Chrome, or the mic on your keyboard.",
  "not-allowed": "Allow the microphone for this site, then try again.",
  "service-not-allowed": "Allow the microphone for this site, then try again.",
  "audio-capture": "No microphone was found.",
};

const PLACEHOLDER = {
  off: "Talk or type",
  listening: "Listening. It sends by itself when you pause.",
  waiting: "Talk or type",
  speaking: "Speaking…",
};

const PREFS = "yaadigo-assistant";
function readPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS)) ?? {}; } catch { return {}; }
}
function writePrefs(change) {
  try { localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), ...change })); } catch { /* private mode */ }
}

/** Read the server's event stream. */
async function* events(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let end;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const type = frame.match(/^event: (.+)$/m)?.[1];
      const data = frame.match(/^data: (.+)$/m)?.[1];
      if (type && data) yield { type, data: JSON.parse(data) };
    }
  }
}

/**
 * The staff assistant, on every admin screen.
 *
 * It rests as an icon; tapping it starts a spoken conversation (lib/assistant/voice.js). Or type.
 * After a call it fills in the entry and shows it; nothing is
 * saved until the person presses Save or says "save", and a WhatsApp message is only ever
 * opened in their own WhatsApp for them to send.
 */
export default function Assistant({ canUpdateLeads, seesTeam }) {
  // "icon" at rest, "small" while talking (one button and the latest reply,
  // the page stays usable), "full" for typing and reading back.
  const [view, setView] = useState("icon");
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(null);
  const [voiceState, setVoiceState] = useState("off");
  const [language, setLanguage] = useState("hi-IN");
  const [sound, setSound] = useState(true);
  const [error, setError] = useState(null);
  const [left, setLeft] = useState(null);

  const pathname = usePathname();
  const router = useRouter();
  const leadId = pathname?.match(/^\/admin\/leads\/([^/]+)$/)?.[1] ?? null;
  const lastQuote = pathname?.match(/^\/admin\/quotations\/([^/]+)$/)?.[1];
  const quotationId = lastQuote && lastQuote !== "new" ? lastQuote : null;
  const voice = useRef(null);
  const latest = useRef({});
  const request = useRef(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);

  const patchLast = (change) =>
    setMessages((list) => list.map((m, i) => (i === list.length - 1 ? { ...m, ...change(m) } : m)));

  async function send(text, { fromButton = false } = {}) {
    const content = text.trim();
    if (!content || request.current) return;
    const spoken = voiceState !== "off" || Boolean(voice.current?.talking);
    const history = [...messages, { role: "user", content }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setError(null);
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    let failed = null;
    let heardAnything = false;
    const hindi = language === "hi-IN";
    // No Hindi voice on this device: ask for Hindi in English letters, which
    // its English voice can at least pronounce.
    const roman = hindi && !speaksHindi(window.speechSynthesis);
    const line = (devanagari, latin, english) => (!hindi ? english : roman ? latin : devanagari);
    const speech = getVoice().beginReply({ aloud: sound });
    // A person says "one second" rather than going silent.
    const waiting = setTimeout(() => speech.filler(line("एक सेकंड, देखता हूँ।", "Ek second, dekhta hoon.", "One second, let me check.")), 1200);
    try {
      // Recent turns only, starting on the person's own words.
      const recent = history
        .filter((m) => m.content || m.proposal)
        .slice(-12)
        .map((m) => ({
          role: m.role,
          content: `${m.content || "(Showed an entry to check.)"}${m.proposal ? `\n[Entry for ${m.proposal.customer}: ${m.saved ? `saved by the person${m.saved.leadId ? `, leadId ${m.saved.leadId}` : ""}` : "not saved"}]` : ""}`.slice(0, 4000),
        }));
      while (recent[0]?.role !== "user") recent.shift();
      const response = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          quotationId,
          messages: recent,
          aloud: sound || spoken,
          roman,
          // The app's own buttons are written in English; the person may not be.
          replyIn: fromButton ? (language === "hi-IN" ? "Hindi" : "English") : undefined,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        failed = (await response.json().catch(() => ({}))).message ?? "The assistant isn't reachable.";
      } else {
        for await (const { type, data } of events(response)) {
          if (type === "text") {
            heardAnything = true;
            speech.say(data.text);
            setLooking(null);
            patchLast((m) => ({ content: m.content + data.text }));
          } else if (type === "tool") setLooking(LOOKING[data.name] ?? "Checking");
          else if (type === "proposal") {
            patchLast(() => ({ proposal: data }));
            setView((v) => (v === "icon" ? "small" : v));
          } else if (type === "open") {
            patchLast(() => ({ opened: data }));
            goTo(data);
          } else if (type === "done") setLeft(data.left ?? null);
          else if (type === "error") failed = data.message;
        }
      }
    } catch (problem) {
      if (problem.name === "AbortError") return;
      failed = "The connection dropped. Try again.";
    } finally {
      clearTimeout(waiting);
      request.current = null;
      setBusy(false);
      setLooking(null);
    }
    if (!failed && !heardAnything) failed = "The assistant didn't answer that time. Try again.";
    if (failed) {
      voice.current?.stop();
      setView((v) => (v === "icon" ? "small" : v));
      setError(failed);
      setMessages((list) => (list.at(-1)?.role === "assistant" && !list.at(-1).content && !list.at(-1).proposal ? list.slice(0, -2) : list));
      setDraft((current) => current || content);
      return;
    }
    speech.end();
  }

  /** Show a screen. On a phone the full panel covers it, so it shrinks; the conversation goes on. */
  function goTo({ href, quote }) {
    if (!href?.startsWith("/admin")) return;
    if (quote) leaveQuoteAsk(quote.leadId, quote.ask);
    router.push(href);
    if (window.innerWidth < 640) setView("small");
  }

  async function save(index) {
    const { proposal } = messages[index];
    const card = cardOf(proposal);
    const mark = (change) => setMessages((list) => list.map((m, i) => (i === index ? { ...m, ...change } : m)));
    mark({ saving: true, saveError: null });
    try {
      const response = await fetch(card.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(proposal.update),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const problem = data.message ?? "That didn't save. Try again.";
        mark({ saving: false, saveError: problem });
        if (voice.current?.talking) voice.current.reply(problem, { aloud: sound });
        return;
      }
      mark({ saving: false, saved: data });
      const quote = proposal.kind === "lead" ? proposal.update.quote : null;
      if (quote && data.leadId) goTo({ href: newQuote(data.leadId), quote: { leadId: data.leadId, ask: quote } });
      else router.refresh();
      if (voice.current?.talking) {
        const latin = !speaksHindi(window.speechSynthesis);
        voice.current.reply(language !== "hi-IN" ? "Saved. What's next?" : latin ? "Save ho gaya. Aur bataiye?" : "सेव हो गया। और बताइए?", { aloud: sound });
      }
    } catch {
      voice.current?.stop();
      mark({ saving: false, saveError: "Couldn't reach the server. It may not have saved; " + card.retry + "." });
    }
  }

  /** What was said: "save" acts on the card waiting on screen, anything else is a message. */
  function heardAll(text) {
    const waiting = messages.findLastIndex((m) => m.proposal);
    if (waiting !== -1 && !messages[waiting].saved && meansSave(text)) {
      setDraft("");
      save(waiting);
    } else send(text);
  }

  function getVoice() {
    voice.current ??= createVoice({
      Recognition: window.SpeechRecognition ?? window.webkitSpeechRecognition,
      synth: window.speechSynthesis,
      Utterance: window.SpeechSynthesisUtterance,
      onState: setVoiceState,
      onHeard: setDraft,
      onSend: (text) => latest.current.heardAll(text),
      onProblem: (code) => setError(PROBLEMS[code] ?? "Voice didn't work just now. You can type instead."),
    });
    return voice.current;
  }

  function talk(code = language) {
    setError(null);
    request.current?.abort(); // talking over an answer drops the rest of it
    getVoice().start(code);
  }

  // The voice and the page's own events outlive one render; this keeps them
  // calling the current one.
  useEffect(() => {
    latest.current = { heardAll, send, talk, getVoice };
  });

  useEffect(() => {
    const onOpen = (event) => {
      const prefs = readPrefs();
      if (prefs.language) setLanguage(prefs.language);
      if (prefs.sound === false) setSound(false);
      setView((v) => (v === "full" ? v : "small"));
      latest.current.getVoice();
      if (event.detail?.ask) latest.current.send(event.detail.ask, { fromButton: true });
      else latest.current.talk(prefs.language);
    };
    window.addEventListener(ASSISTANT_EVENT, onOpen);
    return () => window.removeEventListener(ASSISTANT_EVENT, onOpen);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, looking, error, view]);

  useEffect(() => () => { voice.current?.stop(); request.current?.abort(); }, []);

  function close() {
    voice.current?.stop();
    setView("icon");
  }

  const talking = voiceState !== "off";
  function submit() {
    // Mid-sentence, Send means "that's all": it goes the same way speech does.
    if (voiceState === "listening") voice.current?.sendNow();
    else send(draft);
  }

  const suggestions = [
    canUpdateLeads && leadId && "What is still missing on this lead?",
    seesTeam ? "What needs my attention today?" : "Who should I call first?",
    seesTeam ? "How much work has each person done this week?" : "How am I doing this month?",
    seesTeam && "How is website traffic this week?",
  ].filter(Boolean);

  const corner = /^\/admin\/(quotations|trips)\//.test(pathname ?? "") ? ABOVE_BAR : LOW;
  const micOn = talking && voiceState !== "speaking";
  const tapMic = () => (micOn ? voice.current?.stop() : talk());

  if (view === "icon") {
    return (
      <button
        type="button"
        aria-label="Talk to the assistant"
        onClick={() => window.dispatchEvent(new CustomEvent(ASSISTANT_EVENT))}
        className={`${CORNER} ${corner} grid h-13 w-13 place-items-center rounded-full bg-accent-deep text-white shadow-lg`}
      >
        <SparkleIcon size={21} className="text-lime" />
      </button>
    );
  }

  if (view === "small") {
    const latestReply = messages.findLastIndex((m) => m.role === "assistant");
    const reply = messages[latestReply];
    const status = busy && voiceState !== "speaking" ? `${looking ?? "Thinking"}…` : { listening: "Listening", waiting: "Thinking…", speaking: "Speaking" }[voiceState] ?? "Tap to talk";
    return (
      <section role="dialog" aria-label="Assistant" onKeyDown={(e) => e.key === "Escape" && close()} className={`${CORNER} ${corner} flex w-[min(300px,calc(100vw-32px))] flex-col items-end gap-2`}>
        {(reply?.content || reply?.proposal || draft || error) && (
          <div aria-live="polite" className="max-h-[52dvh] w-full overflow-y-auto rounded-2xl rounded-br-md border border-paper-line bg-paper px-3.5 py-3 shadow-xl">
            {draft && <p className="text-[13.5px] leading-snug text-paper-text-muted">{draft}</p>}
            {!draft && reply?.content && !reply.saved && <p className="whitespace-pre-wrap text-[13.5px] leading-snug text-paper-text">{reply.content.trim()}</p>}
            {reply?.proposal && <EntryCard small message={reply} onSave={() => save(latestReply)} onOpen={goTo} />}
            {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          </div>
        )}
        <div className="flex h-13 items-center rounded-full bg-accent-deep pl-1.5 text-white shadow-lg">
          <button type="button" onClick={close} aria-label="Close the assistant" className="h-10 w-9 text-[19px] leading-none">×</button>
          <button type="button" onClick={() => { voice.current?.stop(); setView("full"); }} className="h-10 px-2 text-[12.5px] font-semibold">Type</button>
          <span role="status" className="max-w-[130px] truncate px-2 text-[12.5px]">{status}</span>
          <button
            type="button"
            onClick={tapMic}
            aria-pressed={micOn}
            aria-label={micOn ? "Stop talking" : voiceState === "speaking" ? "Interrupt and talk" : "Talk"}
            className={`grid h-13 w-13 place-items-center rounded-full ${micOn ? "bg-danger text-white" : "bg-lime text-accent-deep"}`}
          >
            {micOn ? <span className="h-4 w-4 rounded-[3px] bg-current" aria-hidden="true" /> : <SparkleIcon size={21} />}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      role="dialog"
      aria-label="Assistant"
      onKeyDown={(e) => e.key === "Escape" && close()}
      className="fixed inset-x-0 bottom-0 top-14 z-50 flex flex-col rounded-t-3xl border border-paper-line bg-paper shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:h-[min(640px,calc(100dvh-48px))] sm:w-[400px] sm:rounded-3xl"
    >
      <header className="flex items-center justify-between border-b border-paper-line px-4 py-3">
        <h2 className="flex items-center gap-2 text-[14.5px] font-bold text-paper-text">
          <SparkleIcon size={16} className="text-accent" /> Assistant
        </h2>
        <div className="-mr-2 flex items-center">
          <button
            type="button"
            aria-pressed={sound}
            onClick={() => {
              const next = !sound;
              setSound(next);
              writePrefs({ sound: next });
              if (!next && voiceState === "speaking") voice.current?.reply("", { aloud: false });
            }}
            className="h-9 px-3 text-[13px] font-semibold text-paper-text-muted"
          >
            {sound ? "Sound on" : "Sound off"}
          </button>
          <button type="button" onClick={close} className="h-9 px-3 text-[13px] font-semibold text-paper-text-muted">Close</button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div>
            <p className="text-[14px] leading-relaxed text-paper-text">
              {canUpdateLeads
                ? "Finished a call? Tap Talk and tell me what was said. I'll fill in the entry and answer aloud. Or ask about your work."
                : "Ask me anything about the work you can see here."}
            </p>
            <div className="mt-3 flex flex-col items-start gap-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => send(s, { fromButton: true })} className="rounded-full border border-paper-line-strong bg-card px-3.5 py-2 text-left text-[13px] font-medium text-paper-text">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <ol className="flex flex-col gap-3">
          {messages.map((m, i) => (
            <li key={i} className={m.role === "user" ? "ml-10 self-end" : "mr-4"}>
              {m.content && (
                <p className={`whitespace-pre-wrap text-[14px] leading-relaxed text-paper-text ${m.role === "user" ? "rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2.5" : ""}`}>
                  {m.content.trim()}
                </p>
              )}
              {m.opened && (
                <button type="button" onClick={() => goTo({ href: m.opened.href.split("?")[0] === "/admin/quotations/new" ? "/admin/quotations" : m.opened.href })} className="mt-2 text-left text-[13px] font-semibold text-accent-deep underline">
                  {m.opened.label}
                </button>
              )}
              {m.proposal && <EntryCard message={m} onSave={() => save(i)} onOpen={goTo} />}
            </li>
          ))}
        </ol>
        {busy && <p className="mt-3 text-[13px] text-paper-text-muted">{looking ?? "Thinking"}…</p>}
        {error && <p role="alert" className="mt-3 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-paper-text">{error}</p>}
        {left !== null && left <= 10 && (
          <p className="mt-3 text-[12.5px] text-paper-text-muted">
            {left === 0 ? "That was today's last message." : `${left} message${left === 1 ? "" : "s"} left today.`}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        className="border-t border-paper-line px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3"
      >
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
          }}
          rows={2}
          maxLength={3500}
          placeholder={PLACEHOLDER[voiceState]}
          aria-label="Message the assistant"
          className="w-full resize-none rounded-xl border border-paper-line-strong bg-card px-3 py-2.5 text-[16px] leading-snug text-paper-text outline-none focus:border-accent sm:text-[14px]"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={tapMic}
            aria-pressed={micOn}
            disabled={busy && !talking}
            className={`h-11 flex-1 rounded-full text-[13.5px] font-semibold disabled:opacity-40 ${micOn ? "bg-danger text-white" : "bg-lime text-accent-deep"}`}
          >
            {voiceState === "speaking" ? "Interrupt and talk" : talking ? "Stop talking" : "Talk"}
          </button>
          <div role="group" aria-label="Voice language" className="flex h-11 items-center rounded-full border border-paper-line-strong p-1">
            {VOICES.map((v) => (
              <button
                key={v.code}
                type="button"
                aria-label={v.name}
                aria-pressed={language === v.code}
                disabled={talking}
                onClick={() => { setLanguage(v.code); writePrefs({ language: v.code }); }}
                className={`h-full min-w-10 rounded-full px-2 text-[12.5px] font-semibold ${language === v.code ? "bg-accent-soft text-accent-deep" : "text-paper-text-muted"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <button type="submit" disabled={busy || !draft.trim()} className="h-11 rounded-full bg-accent px-5 text-[13.5px] font-semibold text-white disabled:opacity-40">
            Send
          </button>
        </div>
      </form>
    </section>
  );
}

function EntryCard({ message, onSave, onOpen, small = false }) {
  const { proposal, saving, saved, saveError } = message;
  const card = cardOf(proposal);
  const text = proposal.update.whatsappMessage;
  const href = text && proposal.phone ? whatsappTo(proposal.phone, text) : null;
  return (
    <div className="mt-2 rounded-2xl border border-paper-line-strong bg-card px-4 py-3.5">
      <p className="text-[14px] font-bold text-paper-text">{proposal.customer}</p>
      {!(small && saved) && <dl className="mt-2 flex flex-col gap-1.5">
        {proposal.rows.map((row) => (
          <div key={row.label} className="flex gap-3 text-[13px] leading-snug">
            <dt className="w-[76px] shrink-0 text-paper-text-muted">{row.label}</dt>
            <dd className="min-w-0 text-paper-text">{row.value}</dd>
          </div>
        ))}
      </dl>}
      {saveError && <p role="alert" className="mt-2 text-[12.5px] text-danger">{saveError}</p>}
      {saved ? (
        <div className="mt-3 flex items-center justify-between gap-3 text-[13px] font-semibold">
          <p role="status" className="text-good">{saved.already ? "Already in the CRM" : card.saved}</p>
          {saved.href && <button type="button" onClick={() => onOpen(saved)} className="h-9 text-accent-deep underline">Open it</button>}
        </div>
      ) : (
        <button type="button" onClick={onSave} disabled={saving} className="mt-3 h-10 w-full rounded-full bg-accent text-[13.5px] font-semibold text-white disabled:opacity-50">
          {saving ? "Saving…" : card.button}
        </button>
      )}
      {text && (
        <div className="mt-3 border-t border-paper-line pt-3">
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-paper-text">{text}</p>
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" className="mt-2.5 flex h-10 items-center justify-center gap-2 rounded-full border border-paper-line-strong text-[13px] font-semibold text-paper-text">
              <WhatsAppIcon size={14} /> Open in WhatsApp
            </a>
          )}
        </div>
      )}
    </div>
  );
}
