"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Send a change, then refresh the server components in place: the screen
 * updates without a reload, and `pending` stays true until the new data has
 * rendered, so a button never looks finished before the page agrees.
 */
export function useAction() {
  const router = useRouter();
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [refreshing, startTransition] = useTransition();

  async function run(url, { method = "POST", body, then } = {}) {
    setError(null);
    setSending(true);
    try {
      const init = { method };
      if (body instanceof FormData) init.body = body;
      else if (body !== undefined) {
        init.body = JSON.stringify(body);
        init.headers = { "Content-Type": "application/json" };
      }
      const response = await fetch(url, init);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.message ?? "That didn't work. Try again.");
        return null;
      }
      startTransition(() => {
        if (then) then(data);
        else router.refresh();
      });
      return data;
    } catch {
      setError("You seem to be offline. Check your connection and try again.");
      return null;
    } finally {
      setSending(false);
    }
  }

  return { run, error, setError, pending: sending || refreshing };
}
