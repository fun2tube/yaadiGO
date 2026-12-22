import "server-only";

import { getProvider } from "@/lib/ai";
import { createAnthropic } from "@/lib/ai/providers/anthropic";

/**
 * Which AI answers the staff assistant.
 *
 * Claude when ANTHROPIC_API_KEY is set; otherwise whatever already runs the
 * website's planner. Separate from AI_PROVIDER so turning Claude on for staff
 * does not also move the public site, which has far more traffic, onto it.
 */
// The cheapest current Claude: enough for entries and lookups, and at 50 messages
// a day each the larger one costs about twenty times as much.
const DEFAULT_MODEL = "claude-haiku-5-5";

export function getAssistantProvider() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey) return createAnthropic({ apiKey, model: process.env.ASSISTANT_MODEL || DEFAULT_MODEL });
  return getProvider();
}

/** An error in words for staff, never a stack trace or a provider's raw text. */
export function assistantError(error, provider) {
  if (error?.name === "RateLimitedError") return "That's a lot of questions in one hour. Try again in a little while.";
  if (error?.code === "AI_TIMEOUT") return "The assistant took too long. Try again.";
  const api = provider?.describeApiError?.(error);
  if (api) {
    console.error("[assistant]", api.provider, api.status, api.text);
    if (api.status === 401 || api.status === 403) return "The assistant's AI key was refused. Ask the admin to check it.";
    if (api.status === 429) return "The assistant has hit its usage limit. Try again later. Everything else in the CRM still works.";
    if (api.status === 400 && /credit|billing/i.test(api.text ?? "")) return "The assistant's AI account is out of credit.";
    return "The assistant is busy. Try again in a minute.";
  }
  console.error("[assistant]", error);
  return "The assistant couldn't finish that. Try again.";
}
