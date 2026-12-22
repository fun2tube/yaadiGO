import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVoice, meansSave, speechLang, speechParts, GIVE_UP_MS, QUIET_MS } from "@/lib/assistant/voice";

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
    expect(speechParts("**Neha Kapoor (Practice)** first.\n- Budget 2.5 lakh")).toEqual(["Neha Kapoor  first.", "Budget 2.5 lakh"]);
  });
});
