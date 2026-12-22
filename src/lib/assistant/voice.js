/**
 * A spoken conversation, using the browser's own speech in and out.
 *
 * One tap starts it. It listens, sends by itself once the person has been
 * quiet for a moment, reads the reply aloud, and listens again until they
 * stop it. It never listens while it is speaking, or it would hear itself.
 *
 * No React here, so the turn-taking can be tested with fake speech engines.
 * States: "off" | "listening" | "waiting" (for the reply) | "speaking".
 */

// Long enough to think mid-sentence, short enough not to feel stuck.
export const QUIET_MS = 2200;
// Nobody said anything at all: stop holding the microphone open.
export const GIVE_UP_MS = 15000;

const DEVANAGARI = /[\u0900-\u097F]/;
export const speechLang = (text) => (DEVANAGARI.test(text) ? "hi-IN" : "en-IN");

/** What to say: no markdown, and short pieces, because Chrome cuts long ones off. */
export function speechParts(text) {
  const clean = String(text ?? "")
    .replace(/[*_#`]/g, "")
    .replace(/^\s*[-•]\s*/gm, "")
    .replace(/\(Practice\)/gi, "")
    .replace(/\n+/g, ". ")
    .replace(/([.!?।])\s*\./g, "$1")
    .trim();
  return (clean.match(/[^.!?।]+(?:[.!?।](?=\d)[^.!?।]*)*[.!?।]*/g) ?? []).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** "Save", "सेव कर दो", "haan save karo": the whole utterance, not a sentence that happens to contain it. */
export function meansSave(text) {
  const words = String(text ?? "").toLowerCase().replace(/[.,!?।]/g, " ").trim().split(/\s+/);
  const save = ["save", "सेव"];
  const filler = ["yes", "ok", "okay", "please", "it", "haan", "ha", "karo", "kar", "do", "kardo", "karde", "de", "this", "हाँ", "हां", "ठीक", "है", "करो", "कर", "दो", "दे", "इसे", "इसको", "ओके"];
  return words.some((w) => save.includes(w)) && words.every((w) => save.includes(w) || filler.includes(w));
}

export function createVoice({ Recognition, synth, Utterance, onState, onHeard, onSend, onProblem }) {
  let state = "off";
  let talking = false; // in a hands-free conversation
  let lang = "hi-IN";
  let session = null;
  let said = [];
  let live = "";
  let quiet = null;
  let giveUp = null;
  let speech = 0;

  const set = (next) => {
    if (state !== next) onState((state = next));
  };
  const heard = () => [...said, live].join(" ").replace(/\s+/g, " ").trim();
  const clear = () => {
    clearTimeout(quiet);
    clearTimeout(giveUp);
  };

  function dropSession() {
    clear();
    const old = session;
    session = null;
    old?.abort();
  }

  function finish() {
    const text = heard();
    dropSession();
    if (!text) return stop();
    set("waiting");
    onSend(text);
  }

  // Android repeats itself in "continuous" mode, so this runs short sessions
  // one after another and joins what each one heard.
  function openSession() {
    const mine = new Recognition();
    session = mine;
    mine.lang = lang;
    mine.interimResults = true;
    mine.continuous = false;
    mine.onresult = (event) => {
      if (session !== mine) return;
      live = [...event.results].map((r) => r[0].transcript.trim()).join(" ");
      onHeard(heard());
      clear();
      quiet = setTimeout(finish, QUIET_MS);
    };
    mine.onerror = (event) => {
      if (session !== mine || event.error === "no-speech" || event.error === "aborted") return;
      onProblem(event.error);
      stop();
    };
    mine.onend = () => {
      if (session !== mine) return;
      if (live) said.push(live);
      live = "";
      openSession();
    };
    try {
      mine.start();
    } catch {
      onProblem("start");
      stop();
    }
  }

  function listen() {
    dropSession();
    said = [];
    live = "";
    onHeard("");
    set("listening");
    giveUp = setTimeout(stop, GIVE_UP_MS);
    openSession();
  }

  function hush() {
    speech += 1;
    synth?.cancel();
  }

  function stop() {
    talking = false;
    dropSession();
    hush();
    set("off");
  }

  const next = () => (talking ? listen() : set("off"));

  return {
    /** Start talking. Must be called from a tap: phones only allow sound and the mic after one. */
    start(language) {
      if (!Recognition) return onProblem("unsupported");
      lang = language;
      talking = true;
      hush();
      if (synth && Utterance) synth.speak(new Utterance(" "));
      listen();
    },
    stop,
    /** Send now instead of waiting for quiet. */
    sendNow() {
      if (state === "listening") finish();
    },
    /** The reply is ready. Reads it out if sound is on, then listens again if this is a conversation. */
    reply(text, { aloud }) {
      const parts = aloud && synth && Utterance ? speechParts(text) : [];
      hush();
      dropSession(); // Save can be tapped mid-listen
      if (parts.length === 0) return next();
      const mine = speech;
      set("speaking");
      const language = speechLang(text);
      const voice = synth.getVoices?.().find((v) => v.lang?.replace("_", "-") === language);
      const say = (index) => {
        if (speech !== mine) return;
        if (index === parts.length) return next();
        const u = new Utterance(parts[index]);
        u.lang = language;
        if (voice) u.voice = voice;
        u.onend = () => say(index + 1);
        u.onerror = () => { if (speech === mine) next(); };
        synth.speak(u);
      };
      say(0);
    },
    get talking() {
      return talking;
    },
  };
}
