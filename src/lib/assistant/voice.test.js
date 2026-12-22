import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVoice, meansSave, speakable, speaksHindi, speechLang, takeSentences, GIVE_UP_MS, QUIET_MS } from "@/lib/assistant/voice";

let mic, spoken, calls, voice;
class Recognition {
  start() { this.on = true; mic = this; calls.starts += 1; }
  abort() { this.on = false; }
  hear(text) { this.onresult({ results: [[{ transcript: text }]] }); }
}
class Utterance { constructor(text) { this.text = text; } }

beforeEach(() => {
  vi.useFakeTimers();
  mic = null;
  spoken = [];
  calls = { starts: 0, states: [], sent: [], problems: [] };
  voice = createVoice({
    Recognition, Utterance,
    synth: { speak: (u) => u.text.trim() && spoken.push(u), cancel: vi.fn(), getVoices: () => [] },
    onState: (s) => calls.states.push(s), onHeard: () => {}, onSend: (t) => calls.sent.push(t), onProblem: (c) => calls.problems.push(c),
  });
});
afterEach(() => vi.useRealTimers());

describe("a spoken conversation", () => {
  it("sends after a pause, speaks the reply, then listens again", () => {
    voice.start("hi-IN");
    mic.hear("राहुल से बात हुई");
    vi.advanceTimersByTime(QUIET_MS - 1);
    expect(calls.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(calls.sent).toEqual(["राहुल से बात हुई"]);
    expect(mic.on).toBe(false);

    voice.reply("ठीक है। सेव बोलिए।", { aloud: true });
    expect(spoken.map((u) => [u.text, u.lang])).toEqual([["ठीक है।", "hi-IN"]]);
    expect(mic.on).toBe(false); // it must not hear itself
    spoken[0].onend();
    expect(spoken[1].text).toBe("सेव बोलिए।");
    spoken[1].onend();
    expect(mic.on).toBe(true);
    expect(calls.states).toEqual(["listening", "waiting", "speaking", "listening"]);
  });

  it("joins what was said across a short pause, without repeating it", () => {
    voice.start("hi-IN");
    const first = mic;
    first.hear("four people");
    first.onend();
    expect(mic).not.toBe(first);
    mic.hear("Manali");
    vi.advanceTimersByTime(QUIET_MS);
    expect(calls.sent).toEqual(["four people Manali"]);
  });

  it("lets go of the microphone when nobody speaks, and on Stop", () => {
    voice.start("en-IN");
    vi.advanceTimersByTime(GIVE_UP_MS);
    expect(mic.on).toBe(false);
    expect(calls.states.at(-1)).toBe("off");

    voice.start("en-IN");
    mic.hear("hello");
    voice.stop();
    vi.advanceTimersByTime(QUIET_MS * 2);
    expect(calls.sent).toEqual([]);
    expect(mic.on).toBe(false);
  });

  it("can be interrupted: talking over a reply silences it and listens", () => {
    voice.start("hi-IN");
    voice.reply("One. Two.", { aloud: true });
    voice.start("hi-IN");
    expect(mic.on).toBe(true);
    spoken[0].onend(); // the cancelled reply must not carry on
    expect(spoken).toHaveLength(1);
    expect(calls.states.at(-1)).toBe("listening");
  });

  it("starts speaking on the first sentence, before the reply is finished", () => {
    voice.start("hi-IN");
    const r = voice.beginReply({ aloud: true });
    r.say("पहले नेहा को ");
    expect(spoken).toHaveLength(0);
    r.say("कॉल कीजिए। फिर");
    expect(spoken.map((u) => u.text)).toEqual(["पहले नेहा को कॉल कीजिए।"]);
    spoken[0].onend();
    expect(mic.on).toBe(false); // more is coming; not our turn to listen yet
    r.say(" राहुल को।");
    r.end();
    expect(spoken[1].text).toBe("फिर राहुल को।");
    spoken[1].onend();
    expect(mic.on).toBe(true);
  });

  it("fills a silence once, and only before the answer starts", () => {
    const r = voice.beginReply({ aloud: true });
    r.filler("एक सेकंड।");
    r.filler("एक सेकंड।");
    expect(spoken).toHaveLength(1);
    const s = voice.beginReply({ aloud: true });
    s.say("हाँ");
    s.filler("एक सेकंड।");
    expect(spoken).toHaveLength(1);
  });

  it("does not hang when the phone never says it finished speaking", () => {
    voice.start("hi-IN");
    voice.reply("ठीक है।", { aloud: true });
    vi.advanceTimersByTime(10000);
    expect(mic.on).toBe(true);
  });

  it("knows a device that has no Hindi voice", () => {
    const has = (...langs) => speaksHindi({ getVoices: () => langs.map((lang) => ({ lang })) });
    expect(has("en-US", "hi_IN")).toBe(true);
    expect(has("en-US", "en-GB")).toBe(false);
    expect(has()).toBe(true); // not loaded yet
  });

  it("does not start listening after a typed question", () => {
    voice.reply("Two calls are due.", { aloud: true });
    spoken[0].onend();
    expect(calls.starts).toBe(0);
    expect(calls.states.at(-1)).toBe("off");
  });

  it("stops and says why when the microphone is refused", () => {
    voice.start("hi-IN");
    mic.onerror({ error: "not-allowed" });
    expect(calls.problems).toEqual(["not-allowed"]);
    expect(calls.states.at(-1)).toBe("off");
  });
});

describe("speech helpers", () => {
  it("takes only a plain save as save", () => {
    for (const yes of ["save", "Save it.", "सेव कर दो", "हाँ सेव करो", "haan save karo"]) expect(meansSave(yes)).toBe(true);
    for (const no of ["save mat karo", "सेव मत करो", "don't save", "save करने से पहले budget बदलो", "haan", ""]) expect(meansSave(no)).toBe(false);
  });
  it("picks the language and speaks clean text", () => {
    expect(speechLang("पहले Neha को कॉल")).toBe("hi-IN");
    expect(speechLang("Call Neha")).toBe("en-IN");
expect(speakable("**Neha Kapoor (Practice)** - Kerala, 2-3 दिन — ₹2.5 lakh")).toBe("Neha Kapoor, Kerala, 2 से 3 दिन, ₹2.5 lakh");
    expect(takeSentences("- पहली बात\n- दूसरी। Budget 2.5 la")).toEqual({ sentences: ["पहली बात", "दूसरी।"], rest: " Budget 2.5 la" });
    // Never just a dash, which a voice reads as "minus".
    expect(takeSentences(" - ", { last: true }).sentences).toEqual([]);
  });
});
