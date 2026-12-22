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
export const QUIET_MS = 1500;
// Nobody said anything at all: stop holding the microphone open.
export const GIVE_UP_MS = 15000;

const DEVANAGARI = /[\u0900-\u097F]/;
export const speechLang = (text) => (DEVANAGARI.test(text) ? "hi-IN" : "en-IN");

/**
 * Text as it should be heard. A voice reads "-" as "minus" and "*" as "star",
 * so punctuation that only means something on a screen comes out.
 */
export function speakable(text) {
  return String(text ?? "")
    .replace(/\(Practice\)/gi, "")
    .replace(/[*_#`|~]/g, "")
    .replace(/(\d)\s*[-–—]\s*(?=\d)/g, "$1 से ")
    .replace(/(^|\s)[-–—•]+(?=\s|$)/g, "$1, ")
    .replace(/[–—]/g, ", ")
    .replace(/(\p{L})-(?=\p{L})/gu, "$1 ")
    .replace(/\s*,(\s*,)*\s*/g, ", ")
    .replace(/^[\s,]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split off the finished sentences; what is left may still be growing. */
export function takeSentences(text, { last = false } = {}) {
  const sentences = [];
  let rest = text;
  let m;
  while ((m = rest.match(/^[\s\S]*?(?:[।!?]+|\.(?=\s)|\n)/))) {
    sentences.push(m[0]);
    rest = rest.slice(m[0].length);
  }
  if (last && rest) {
    sentences.push(rest);
    rest = "";
  }
  return { sentences: sentences.map(speakable).filter((s) => /[\p{L}\p{N}]/u.test(s)), rest };
}

const isHindi = (voice) => /^hi\b|^hi[-_]/i.test(voice.lang ?? "");

/**
 * Does this device have a Hindi voice? Without one the browser hands Hindi
 * script to an English voice, which skips every word and reads only the
 * punctuation. False only when the list has loaded and has none.
 */
export function speaksHindi(synth) {
  const voices = synth?.getVoices?.() ?? [];
  return voices.length === 0 || voices.some(isHindi);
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
  // The reply being spoken. A new one, or Stop, replaces it, and everything
  // still arriving for the old one is ignored.
  let speech = null;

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
    clearTimeout(speech?.watchdog);
    speech = null;
    // Cancelling when nothing is playing makes some phones drop the next line.
    if (synth?.speaking || synth?.pending) synth.cancel();
  }

  function stop() {
    talking = false;
    dropSession();
    hush();
    set("off");
  }

  const next = () => (talking ? listen() : set("off"));

  function speakNext(mine) {
    if (speech !== mine || mine.playing) return;
    const line = mine.queue.shift();
    if (line === undefined) {
      if (mine.ended) {
        hush();
        next();
      }
      return;
    }
    mine.playing = true;
    set("speaking");
    dropSession(); // never listen to ourselves
    const u = new Utterance(line);
    u.lang = speechLang(line);
    const voice = synth.getVoices?.().find((v) => (u.lang === "hi-IN" ? isHindi(v) : v.lang?.replace("_", "-") === u.lang));
    if (voice) u.voice = voice;
    const done = () => {
      if (speech !== mine || mine.current !== u) return;
      clearTimeout(mine.watchdog);
      mine.playing = false;
      speakNext(mine);
    };
    u.onend = done;
    u.onerror = done;
    mine.current = u; // held, or the browser can collect it and never say it finished
    mine.watchdog = setTimeout(done, 5000 + line.length * 160);
    synth.speak(u);
  }

  /**
   * One reply, spoken sentence by sentence as it arrives.
   * Returns { say(chunk), filler(line), end() }.
   */
  function beginReply({ aloud }) {
    hush();
    const mine = { queue: [], rest: "", playing: false, ended: false, words: false, current: null, watchdog: null };
    speech = mine;
    const speaks = aloud && synth && Utterance;
    const add = (lines) => {
      if (speech !== mine || !speaks) return;
      mine.queue.push(...lines);
      speakNext(mine);
    };
    return {
      say(chunk) {
        mine.words = true;
        const { sentences, rest } = takeSentences(mine.rest + chunk);
        mine.rest = rest;
        add(sentences);
      },
      /** Something to fill the silence, only if the answer hasn't started. */
      filler(line) {
        if (!mine.words && !mine.filled) {
          mine.filled = true;
          add([line]);
        }
      },
      end() {
        if (speech !== mine) return;
        add(takeSentences(mine.rest, { last: true }).sentences);
        mine.ended = true;
        speakNext(mine);
      },
    };
  }

  return {
    /** Start talking. Must be called from a tap: phones only allow sound and the mic after one. */
    start(language) {
      if (!Recognition) return onProblem("unsupported");
      lang = language;
      talking = true;
      hush();
      synth?.getVoices?.(); // starts loading the list
      listen();
    },
    stop,
    /** Send now instead of waiting for quiet. */
    sendNow() {
      if (state === "listening") finish();
    },
    beginReply,
    /** A whole reply at once. */
    reply(text, { aloud }) {
      const r = beginReply({ aloud });
      r.say(text);
      r.end();
    },
    get talking() {
      return talking;
    },
  };
}
