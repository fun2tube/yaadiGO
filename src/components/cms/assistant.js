"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SparkleIcon, WhatsAppIcon } from "@/components/icons";
import { whatsappTo } from "@/lib/crm/messages";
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
};

const VOICES = [
  { code: "hi-IN", label: "हिं", name: "Hindi" },
  { code: "en-IN", label: "EN", name: "English" },
];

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
 * Speak or type. After a call it fills in the entry and shows it; nothing is
 * saved until the person presses Save, and a WhatsApp message is only ever
 * opened in their own WhatsApp for them to send.
 */
export default function Assistant({ canUpdateLeads, seesTeam }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(null);
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState("hi-IN");
  const [error, setError] = useState(null);

  const pathname = usePathname();
  const router = useRouter();
  const leadId = pathname?.match(/^\/admin\/leads\/([^/]+)$/)?.[1] ?? null;
  const recognition = useRef(null);
  const request = useRef(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);

  const patchLast = (change) =>
    setMessages((list) => list.map((m, i) => (i === list.length - 1 ? { ...m, ...change(m) } : m)));

  const send = useCallback(
    async (text) => {
      const content = text.trim();
      if (!content || request.current) return;
      recognition.current?.abort();
      const history = [...messages, { role: "user", content }];
      setMessages([...history, { role: "assistant", content: "" }]);
      setDraft("");
      setError(null);
      setBusy(true);
      const controller = new AbortController();
      request.current = controller;
      let failed = null;
      try {
        // Recent turns only, starting on the person's own words.
        const recent = history
          .filter((m) => m.content || m.proposal)
          .slice(-12)
          .map((m) => ({
            role: m.role,
            content: `${m.content || "(Showed an entry to check.)"}${m.proposal ? `\n[Entry for ${m.proposal.customer}: ${m.saved ? "saved by the person" : "not saved"}]` : ""}`.slice(0, 4000),
          }));
        while (recent[0]?.role !== "user") recent.shift();
        const response = await fetch("/api/admin/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leadId, messages: recent }),
          signal: controller.signal,
        });
        if (!response.ok) {
          failed = (await response.json().catch(() => ({}))).message ?? "The assistant isn't reachable.";
        } else {
          for await (const { type, data } of events(response)) {
            if (type === "text") {
              setLooking(null);
              patchLast((m) => ({ content: m.content + data.text }));
            } else if (type === "tool") setLooking(LOOKING[data.name] ?? "Checking");
            else if (type === "proposal") patchLast(() => ({ proposal: data }));
            else if (type === "error") failed = data.message;
          }
        }
      } catch (problem) {
        if (problem.name !== "AbortError") failed = "The connection dropped. Try again.";
      } finally {
        request.current = null;
        setBusy(false);
        setLooking(null);
        if (failed) {
          setError(failed);
          setMessages((list) => (list.at(-1)?.role === "assistant" && !list.at(-1).content && !list.at(-1).proposal ? list.slice(0, -2) : list));
          setDraft((current) => current || content);
        }
      }
    },
    [messages, leadId]
  );

  const listen = useCallback(() => {
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      setError("This browser can't take voice here. Use Chrome, or the mic on your keyboard.");
      inputRef.current?.focus();
      return;
    }
    const session = new Recognition();
    session.lang = voice;
    session.interimResults = true;
    session.continuous = true;
    session.onresult = (event) => setDraft([...event.results].map((r) => r[0].transcript.trim()).join(" "));
    session.onerror = (event) => {
      if (event.error === "not-allowed") setError("Allow the microphone for this site, then try again.");
      else if (event.error === "no-speech") setError("I didn't hear anything. Try again.");
      else if (event.error !== "aborted") setError("Voice didn't work just now. You can type instead.");
    };
    session.onend = () => {
      setListening(false);
      recognition.current = null;
    };
    recognition.current = session;
    setError(null);
    setListening(true);
    session.start();
  }, [voice]);

  useEffect(() => {
    const onOpen = (event) => {
      setOpen(true);
      if (event.detail?.ask) send(event.detail.ask);
      else if (event.detail?.listen && !recognition.current) listen();
    };
    window.addEventListener(ASSISTANT_EVENT, onOpen);
    return () => window.removeEventListener(ASSISTANT_EVENT, onOpen);
  }, [send, listen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, looking, error, open]);

  useEffect(() => () => { recognition.current?.abort(); request.current?.abort(); }, []);

  function close() {
    recognition.current?.abort();
    setOpen(false);
  }

  async function save(index) {
    const { proposal } = messages[index];
    const mark = (change) => setMessages((list) => list.map((m, i) => (i === index ? { ...m, ...change } : m)));
    mark({ saving: true, saveError: null });
    try {
      const response = await fetch("/api/admin/assistant/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(proposal.update),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return mark({ saving: false, saveError: data.message ?? "That didn't save. Try again." });
      mark({ saving: false, saved: true });
      router.refresh();
    } catch {
      mark({ saving: false, saveError: "Couldn't reach the server. It may not have saved; check the lead." });
    }
  }

  const suggestions = [
    canUpdateLeads && leadId && "What is still missing on this lead?",
    seesTeam ? "What needs my attention today?" : "Who should I call first?",
    seesTeam ? "How much work has each person done this week?" : "How am I doing this month?",
    seesTeam && "How is website traffic this week?",
  ].filter(Boolean);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[calc(env(safe-area-inset-bottom)+84px)] right-4 z-30 flex h-12 items-center gap-2 rounded-full bg-accent-deep pl-4 pr-5 text-[13.5px] font-semibold text-white shadow-lg lg:bottom-6 lg:right-6"
      >
        <SparkleIcon size={17} className="text-lime" /> Assistant
      </button>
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
        <button type="button" onClick={close} className="-mr-2 h-9 px-3 text-[13px] font-semibold text-paper-text-muted">Close</button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div>
            <p className="text-[14px] leading-relaxed text-paper-text">
              {canUpdateLeads
                ? "Finished a call? Tell me what was said and I'll fill in the entry. Or ask about your work."
                : "Ask me anything about the work you can see here."}
            </p>
            <div className="mt-3 flex flex-col items-start gap-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-paper-line-strong bg-card px-3.5 py-2 text-left text-[13px] font-medium text-paper-text">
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
              {m.proposal && <EntryCard message={m} onSave={() => save(i)} />}
            </li>
          ))}
        </ol>
        {busy && <p className="mt-3 text-[13px] text-paper-text-muted">{looking ?? "Thinking"}…</p>}
        {error && <p role="alert" className="mt-3 rounded-xl bg-warn-soft px-3.5 py-2.5 text-[13px] text-paper-text">{error}</p>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); send(draft); }}
        className="border-t border-paper-line px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3"
      >
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); }
          }}
          rows={2}
          maxLength={3500}
          placeholder={listening ? "Listening. Speak, then press Send." : "Speak or type"}
          aria-label="Message the assistant"
          className="w-full resize-none rounded-xl border border-paper-line-strong bg-card px-3 py-2.5 text-[16px] leading-snug text-paper-text outline-none focus:border-accent sm:text-[14px]"
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => (listening ? recognition.current?.stop() : listen())}
            aria-pressed={listening}
            className={`h-11 flex-1 rounded-full text-[13.5px] font-semibold ${listening ? "bg-danger text-white" : "bg-lime text-accent-deep"}`}
          >
            {listening ? "Stop" : "Speak"}
          </button>
          <div role="group" aria-label="Voice language" className="flex h-11 items-center rounded-full border border-paper-line-strong p-1">
            {VOICES.map((v) => (
              <button
                key={v.code}
                type="button"
                aria-label={v.name}
                aria-pressed={voice === v.code}
                disabled={listening}
                onClick={() => setVoice(v.code)}
                className={`h-full min-w-10 rounded-full px-2 text-[12.5px] font-semibold ${voice === v.code ? "bg-accent-soft text-accent-deep" : "text-paper-text-muted"}`}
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

function EntryCard({ message, onSave }) {
  const { proposal, saving, saved, saveError } = message;
  const text = proposal.update.whatsappMessage;
  const href = text && proposal.phone ? whatsappTo(proposal.phone, text) : null;
  return (
    <div className="mt-2 rounded-2xl border border-paper-line-strong bg-card px-4 py-3.5">
      <p className="text-[14px] font-bold text-paper-text">{proposal.customer}</p>
      <dl className="mt-2 flex flex-col gap-1.5">
        {proposal.rows.map((row) => (
          <div key={row.label} className="flex gap-3 text-[13px] leading-snug">
            <dt className="w-[76px] shrink-0 text-paper-text-muted">{row.label}</dt>
            <dd className="min-w-0 text-paper-text">{row.value}</dd>
          </div>
        ))}
      </dl>
      {saveError && <p role="alert" className="mt-2 text-[12.5px] text-danger">{saveError}</p>}
      {saved ? (
        <p role="status" className="mt-3 text-[13px] font-semibold text-good">Saved to the CRM</p>
      ) : (
        <button type="button" onClick={onSave} disabled={saving} className="mt-3 h-10 w-full rounded-full bg-accent text-[13.5px] font-semibold text-white disabled:opacity-50">
          {saving ? "Saving…" : "Save to CRM"}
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
