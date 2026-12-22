import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

/** A person waiting on a spoken reply must not wait on a model that is down or silent. */
const asked = [];
let behave = {};
vi.mock("@google/genai", () => ({
  ApiError: class extends Error {},
  GoogleGenAI: class {
    models = {
      generateContentStream: async ({ model, config }) => {
        asked.push([model, config.thinkingConfig]);
        const act = behave[model] ?? "answer";
        if (typeof act === "number") throw Object.assign(new Error("UNAVAILABLE"), { status: act });
        return (async function* () {
          if (act === "silent") await new Promise((_, no) => config.abortSignal.addEventListener("abort", () => no(new Error("aborted"))));
          yield { candidates: [{ content: { parts: [{ text: `${model} says hi.` }] } }] };
          yield { candidates: [{ content: { parts: [{ text: " Bye." }] } }] };
        })();
      },
    };
  },
}));
const { createGemini } = await import("@/lib/ai/providers/gemini");
const ask = async (provider) => {
  asked.length = 0;
  let text = "";
  for await (const e of provider.streamWithTools({ system: "s", messages: [{ role: "user", content: "hi" }], tools: [{ name: "t", description: "d", inputSchema: z.object({}), run: async () => ({}) }], maxOutputTokens: 100, thinkingBudget: 0, fast: true })) if (e.type === "text") text += e.text;
  return text;
};

describe("a fast reply", () => {
  it("passes over a busy and a silent model, answers from the third, and remembers", async () => {
    vi.useFakeTimers();
    const provider = createGemini({ apiKey: "k", model: "gemini-3.6-flash", thinkingBudget: 0 });
    behave = { "gemini-3.5-flash-lite": 503, "gemini-flash-lite-latest": "silent" };
    const reply = ask(provider);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await reply).toBe("gemini-3-flash-preview says hi. Bye.");
    expect(asked).toHaveLength(3);
    // Small models refuse a thinking setting of 0, so it is left off for them.
    expect(asked[0][1]).toBeUndefined();
    expect(asked[2][1]).toEqual({ thinkingBudget: 0 });

    await ask(provider);
    expect(asked.map(([m]) => m)).toEqual(["gemini-3-flash-preview"]);
    vi.useRealTimers();
  });

  it("gives up with an error when every model is down", async () => {
    behave = Object.fromEntries(["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3-flash-preview", "gemini-3.5-flash", "gemini-3.6-flash"].map((m) => [m, 503]));
    await expect(ask(createGemini({ apiKey: "k", model: "gemini-3.6-flash", thinkingBudget: 0 }))).rejects.toMatchObject({ status: 503 });
    expect(asked).toHaveLength(5);
  });
});
