import "server-only";

import { z } from "zod";

/**
 * Claude, over its own Messages API.
 *
 * Only `streamWithTools` is here because only the staff assistant uses it.
 * Each turn is one plain request rather than a token stream: the assistant's
 * answers are a few sentences, and whole replies are simpler to get right
 * than reassembling tool arguments from fragments.
 */

const URL = "https://api.anthropic.com/v1/messages";

class AnthropicError extends Error {
  constructor(status, body) {
    super(body?.error?.message ?? `Claude returned ${status}`);
    this.name = "AnthropicError";
    this.status = status;
    this.body = body;
  }
}

function toJsonSchema(schema) {
  const json = z.toJSONSchema(schema, { target: "draft-7", io: "input" });
  delete json.$schema;
  return json;
}

export function createAnthropic({ apiKey, model, fetchImpl = fetch }) {
  async function post(body, signal) {
    const response = await fetchImpl(URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok) throw new AnthropicError(response.status, await response.json().catch(() => null));
    return response.json();
  }

  return {
    id: "claude",
    label: "Claude",
    model,

    async *streamWithTools({ system, messages, tools, maxOutputTokens, maxTurns = 6, signal }) {
      const byName = new Map(tools.map((tool) => [tool.name, tool]));
      const declarations = tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: toJsonSchema(tool.inputSchema),
      }));
      const history = messages.map(({ role, content }) => ({ role, content }));

      for (let turn = 0; turn < maxTurns; turn += 1) {
        if (signal?.aborted) return;
        const reply = await post(
          {
            model,
            max_tokens: maxOutputTokens,
            // Tools and instructions repeat on every turn, so they are cached.
            system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
            tools: declarations,
            messages: history,
          },
          signal
        );

        const blocks = reply.content ?? [];
        for (const block of blocks) {
          if (block.type === "text" && block.text) yield { type: "text", text: block.text };
        }

        const calls = blocks.filter((block) => block.type === "tool_use");
        if (reply.stop_reason !== "tool_use" || calls.length === 0) return;

        history.push({ role: "assistant", content: blocks });
        const results = [];
        for (const call of calls) {
          const tool = byName.get(call.name);
          let result;
          if (!tool) result = { error: `No such tool: ${call.name}` };
          else {
            const parsed = tool.inputSchema.safeParse(call.input ?? {});
            if (!parsed.success) {
              const issue = parsed.error.issues[0];
              result = { error: `Invalid arguments: ${issue?.path?.join(".") ?? ""} ${issue?.message ?? ""}`.trim() };
            } else {
              try {
                result = await tool.run(parsed.data);
              } catch (error) {
                console.error(`[ai] tool "${call.name}" threw`, error);
                result = { error: "That lookup failed. Say so; do not guess." };
              }
            }
          }
          yield { type: "tool", name: call.name, result };
          results.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(result ?? {}) });
        }
        history.push({ role: "user", content: results });
      }
      yield { type: "text", text: "\n\nI couldn't finish that one. Try asking a smaller question." };
    },

    describeApiError(error) {
      if (!(error instanceof AnthropicError)) return null;
      return { status: error.status, text: error.message, provider: "Claude" };
    },
  };
}
