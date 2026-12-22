"use client";

import { useState } from "react";

/**
 * Where the admin pastes each video's YouTube link after uploading it as
 * Unlisted. Saved together; an empty box hides that video's player again.
 */
export default function TrainingLinksForm({ videos, initial }) {
  const [links, setLinks] = useState(() => Object.fromEntries(videos.map((v) => [v.id, initial?.[v.id] ?? ""])));
  const [state, setState] = useState({ saving: false, message: null, error: false });

  async function save(event) {
    event.preventDefault();
    setState({ saving: true, message: null, error: false });
    const res = await fetch("/api/admin/training", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ links }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (!res?.ok) {
      setState({ saving: false, message: body?.message ?? "Couldn't save. Try again.", error: true });
      return;
    }
    setLinks(Object.fromEntries(videos.map((v) => [v.id, body.links?.[v.id] ?? ""])));
    setState({ saving: false, message: "Saved. The videos show for everyone now.", error: false });
    window.location.reload();
  }

  return (
    <details className="rounded-3xl bg-card p-5 ring-1 ring-paper-line">
      <summary className="cursor-pointer text-[14px] font-semibold text-paper-text">YouTube links (admin)</summary>
      <form onSubmit={save} className="mt-4 space-y-3">
        <p className="text-[12.5px] text-paper-text-muted">Upload each video to YouTube as Unlisted, then paste its link here.</p>
        {videos.map((video) => (
          <label key={video.id} className="block">
            <span className="text-[12.5px] font-semibold text-paper-text">{video.title} <span className="font-normal text-paper-text-faint">({video.who})</span></span>
            <input
              type="url"
              inputMode="url"
              value={links[video.id]}
              onChange={(e) => setLinks({ ...links, [video.id]: e.target.value })}
              placeholder="https://youtu.be/..."
              className="mt-1 h-10 w-full rounded-xl border border-paper-line bg-paper px-3 text-[14px]"
            />
          </label>
        ))}
        <div className="flex items-center gap-3 pt-1">
          <button type="submit" disabled={state.saving} className="tap h-10 rounded-xl bg-accent px-4 text-[14px] font-semibold text-white disabled:opacity-60">
            {state.saving ? "Saving…" : "Save links"}
          </button>
          {state.message ? <span className={`text-[13px] ${state.error ? "text-flare" : "text-accent"}`}>{state.message}</span> : null}
        </div>
      </form>
    </details>
  );
}
