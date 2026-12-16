import "server-only";

import { getRecord, listRecords, mutateBy, updateRecord } from "@/lib/cms/records";
import { OUTBOX, deliverQueued, channelStatus } from "@/lib/crm/notifications";

/**
 * Retry the messages that did not go out.
 *
 * Without this, a message that failed once stayed failed forever. The outbox
 * recorded it honestly — `status: "failed"` with a reason — and then nothing
 * ever looked at it again, so a thirty-second provider outage silently cost a
 * customer their quotation link. The record was accurate and useless.
 *
 * Two states are worth retrying and they mean different things:
 *
 *   `pending` — written when NO provider was configured. These are not
 *   failures; they are messages waiting for `SMTP_URL` to exist. The moment it
 *   does, this worker delivers the backlog, which is why configuring email is a
 *   one-line change rather than a one-line change plus a lost week of
 *   notifications.
 *
 *   `failed`  — a provider refused or the network dropped. Retried on a
 *   widening delay.
 */

/**
 * Minutes before attempt N is allowed. Exponential, capped at a day.
 *
 * Capped rather than unbounded because the common failure here is a provider
 * outage measured in minutes, and the uncommon one is a permanently bad address
 * — which `MAX_ATTEMPTS` handles. A backoff stretching to a week serves
 * neither.
 */
const BACKOFF_MINUTES = [0, 1, 5, 20, 60, 360, 1440];
const MAX_ATTEMPTS = 6;

/**
 * How long a claimed row is left alone. A worker that dies mid-send frees the
 * row after this, and a second worker running at the same time skips it.
 */
const LEASE_MINUTES = 10;

export function nextAttemptAt(row) {
  // Stored since 2026-12-15 (the column existed, but the time was written to
  // a field the table doesn't have, so backoff was counted from creation).
  if (row.nextAttemptAt) return new Date(row.nextAttemptAt).getTime();
  const attempts = Number(row.attempts) || 0;
  const minutes = BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length - 1)];
  const since = new Date(row.lastAttemptAt ?? row.createdAt ?? 0).getTime();
  return since + minutes * 60000;
}

/** Is this row due for another go? */
export function isDue(row, now = Date.now()) {
  if (row.status === "sent") return false;
  // Staff invites and resets never store their link, so a retry could only
  // send a body that says so. They are sent once, live, or not at all.
  if (String(row.event ?? "").startsWith("staff.")) return false;
  // Waiting on configuration, not a failure; due unless a worker holds it.
  if (row.status === "pending") return !row.nextAttemptAt || new Date(row.nextAttemptAt).getTime() <= now;
  if (row.status !== "failed" && row.status !== "queued") return false;
  if ((Number(row.attempts) || 0) >= MAX_ATTEMPTS) return false;
  return nextAttemptAt(row) <= now;
}

/**
 * Run the queue. Safe to call as often as you like.
 *
 * Each row is attempted at most once per run and its attempt count is written
 * before the send, so a worker that dies mid-delivery cannot leave a row that
 * retries forever at zero attempts.
 */
export async function runOutbox({ now = Date.now(), limit = 50 } = {}) {
  const rows = await listRecords(OUTBOX);

  /**
   * A channel with no provider is SKIPPED, not attempted.
   *
   * Caught by running this for real: 17 messages were sitting `pending`
   * because no email provider is configured, and the first run attempted all
   * 17, failed all 17 and charged each one an attempt. Six cron runs later the
   * entire backlog would have been `abandoned` — **before anybody had a chance
   * to set SMTP_URL**, which is the exact scenario the pending state exists to
   * survive.
   *
   * Waiting on configuration is not a delivery failure, and must not be
   * counted as one.
   */
  const channels = channelStatus();
  const usable = (row) =>
    row.channel === "webhook"
      ? true
      : row.channel === "email"
        ? Boolean(channels.email?.configured)
        : Boolean(channels.whatsapp?.configured);

  const waiting = rows.filter((row) => isDue(row, now) && !usable(row));
  const due = rows.filter((row) => isDue(row, now) && usable(row)).slice(0, limit);

  const result = {
    considered: rows.length,
    due: due.length,
    // Reported rather than hidden: "17 waiting for a provider" is the number
    // that tells somebody to go and configure one.
    waitingForProvider: waiting.length,
    sent: 0,
    failed: 0,
    gaveUp: 0,
  };

  for (const row of due) {
    const attempts = (Number(row.attempts) || 0) + 1;

    // Written BEFORE the attempt. If delivery throws in a way we do not catch,
    // the row has still used an attempt — the alternative is a message that
    // retries every minute forever because the counter never advanced.
    // Claim it: the row is locked, re-read, and taken only if nobody else
    // has attempted it since we listed it. Two workers can't both send.
    const claimed = await claim(row, now);
    if (!claimed) {
      result.skipped = (result.skipped ?? 0) + 1;
      continue;
    }

    try {
      await deliverQueued(row);
      await updateRecord(OUTBOX, row.id, {
        status: "sent",
        sentAt: new Date(now).toISOString(),
        reason: null,
        nextAttemptAt: null,
      });
      result.sent += 1;
    } catch (error) {
      const message = String(error?.message ?? error).slice(0, 300);
      const exhausted = attempts >= MAX_ATTEMPTS;

      await updateRecord(OUTBOX, row.id, {
        // A distinct terminal state, so "we are still trying" and "nobody will
        // ever receive this" are not the same word on the outbox screen.
        status: exhausted ? "abandoned" : "failed",
        reason: exhausted ? `Gave up after ${attempts} attempts — ${message}` : message,
        nextAttemptAt: exhausted ? null : new Date(now + backoffMinutes(attempts) * 60000).toISOString(),
      });

      if (exhausted) {
        console.error(`[outbox] gave up on ${row.channel} to ${row.to} — ${message}`);
        result.gaveUp += 1;
      } else {
        result.failed += 1;
      }
    }
  }

  return result;
}

const backoffMinutes = (attempts) => BACKOFF_MINUTES[Math.min(attempts, BACKOFF_MINUTES.length - 1)];

/** Take a row for one attempt, or return null if another worker has it. */
async function claim(row, now) {
  const attempts = (Number(row.attempts) || 0) + 1;
  const taken = await mutateBy(OUTBOX, "id", row.id, async (current) => {
    if (!current) return null;
    if ((Number(current.attempts) || 0) !== (Number(row.attempts) || 0)) return null;
    if (!isDue(current, now)) return null;
    return {
      attempts,
      nextAttemptAt: new Date(now + LEASE_MINUTES * 60000).toISOString(),
    };
  });
  return taken ? { attempts } : null;
}

/**
 * Staff asked for one more go at a message the worker gave up on (or one
 * still failing). Starts its attempts again; the next run sends it.
 */
export async function retryOutboxMessage(id) {
  const row = await getRecord(OUTBOX, id);
  if (!row) return { error: "No such message." };
  if (row.status === "sent") return { error: "That message was already sent." };
  if (String(row.event ?? "").startsWith("staff.")) return { error: "Invites and resets can't be resent from here. Send a new one." };
  await updateRecord(OUTBOX, id, { status: "failed", attempts: 0, nextAttemptAt: null, reason: `Retry asked for. Last error: ${row.reason ?? "none"}`.slice(0, 300) });
  return { ok: true };
}
