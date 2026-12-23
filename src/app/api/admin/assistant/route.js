import { z } from "zod";

import { authorise } from "@/lib/cms/auth";
import "@/lib/crm";
import { enforceRateLimit } from "@/lib/ai";
import { getAssistantProvider, assistantError } from "@/lib/assistant/provider";
import { assistantPrompt } from "@/lib/assistant/prompt";
import { canSeeLead } from "@/lib/crm/scope";
import { buildTools, knownNow } from "@/lib/assistant/tools";
import { giveBack, takeMessage } from "@/lib/assistant/usage";
import { getLead } from "@/lib/crm/leads";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const BodySchema = z.object({
  leadId: z.string().max(80).nullable().optional(),
  aloud: z.boolean().optional(),
  quotationId: z.string().max(80).nullish(),
  roman: z.boolean().optional(),
  replyIn: z.enum(["Hindi", "English"]).optional(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(24)
    .refine((list) => list[0].role === "user" && list.at(-1).role === "user"),
});

/** The staff assistant: a question or a spoken call summary in, words and at most a card to approve out. */
export async function POST(request) {
  const { user, denied } = await authorise(null);
  if (denied) return denied;

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "That didn't look right. Try again." }, { status: 400 });

  const provider = getAssistantProvider();
  if (!provider) {
    return Response.json({ message: "The assistant isn't switched on yet: no AI key is set on the server." }, { status: 503 });
  }
  try {
    enforceRateLimit(request, `assistant:${user.id}`, 80);
  } catch (error) {
    return Response.json({ message: assistantError(error, provider) }, { status: 429 });
  }

  const usage = await takeMessage(user.id);
  if (!usage.ok) {
    return Response.json(
      { message: `You've used all ${usage.limit} of today's messages. They start again at midnight. You can still save entries and fill in leads by hand.` },
      { status: 429 }
    );
  }

  const { messages, aloud, roman, replyIn } = parsed.data;
  const currentLeadId =
    parsed.data.leadId && canSeeLead(user, await getLead(parsed.data.leadId)) ? parsed.data.leadId : null;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const asked = Date.now();
      let firstWords = null;
      const text = (value) => {
        firstWords ??= Date.now() - asked;
        send("text", { text: value });
      };
      try {
        const known = await knownNow(user, { currentLeadId });
        for await (const event of provider.streamWithTools({
          system: assistantPrompt(user, { currentLeadId, aloud, roman, known, replyIn }),
          messages,
          tools: buildTools(user, {
            currentLeadId,
            currentQuotationId: parsed.data.quotationId ?? null,
            onProposal: (proposal) => send("proposal", proposal),
            onOpen: (page) => send("open", page),
          }),
          maxOutputTokens: 1500,
          // Someone is waiting to be spoken to. Nothing here is saved without
          // a person's Save, so there is no reason to buy accuracy with silence;
          // and Gemini takes its thinking out of maxOutputTokens, which could
          // leave only a scrap of an answer.
          thinkingBudget: 0,
          fast: true,
          signal: request.signal,
        })) {
          if (event.type === "text") text(event.text);
          else if (event.type === "tool") {
            send("tool", { name: event.name });
            // The card is up and the words came with it: no second trip to the AI.
            if (event.result?.shown) {
              text(event.result.say);
              break;
            }
          }
        }
        console.info(`[assistant] first words ${firstWords ?? "never"}ms, done ${Date.now() - asked}ms`);
        send("done", { left: usage.left });
      } catch (error) {
        await giveBack(user.id).catch(() => {});
        if (!request.signal.aborted) send("error", { message: assistantError(error, provider) });
      } finally {
        try { controller.close(); } catch { /* the browser already left */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
