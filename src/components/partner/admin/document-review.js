"use client";

import { useState } from "react";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, inputClass } from "@/components/pulse/ui";

/** Check a paper, or reject it with a reason the agent will read. */
export default function DocumentReview({ documentId }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const { run, error, pending } = useAction();
  const send = (status) => run(`/api/admin/partners/documents/${documentId}`, { body: { status, note: status === "rejected" ? note : null } });

  if (rejecting) {
    return (
      <div className="mt-2.5 space-y-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Why, in words the agent will understand"
          aria-label="Reason for rejecting"
          className={`${inputClass} h-10 bg-mist-card text-[13.5px]`}
          autoFocus
        />
        <div className="flex gap-2">
          <button type="button" onClick={() => setRejecting(false)} className={buttonClass("quiet", "sm")}>
            Cancel
          </button>
          <button type="button" disabled={pending || note.trim().length < 3} onClick={() => send("rejected")} className={buttonClass("danger", "sm", "flex-1")}>
            Reject
          </button>
        </div>
        {error ? <p className="text-[12.5px] text-flare">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="mt-2.5">
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => send("verified")} className={buttonClass("lime", "sm", "flex-1")}>
          Looks right
        </button>
        <button type="button" disabled={pending} onClick={() => setRejecting(true)} className={buttonClass("quiet", "sm")}>
          Reject
        </button>
      </div>
      {error ? <p className="mt-1.5 text-[12.5px] text-flare">{error}</p> : null}
    </div>
  );
}
