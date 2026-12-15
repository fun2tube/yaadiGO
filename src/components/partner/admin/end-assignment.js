"use client";

import { useState } from "react";
import { useAction } from "@/components/pulse/use-action";
import { buttonClass, inputClass } from "@/components/pulse/ui";

export default function EndAssignment({ assignmentId, label = "End" }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { run, error, pending } = useAction();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 text-[12.5px] font-semibold text-flare">
        {label}
      </button>
    );
  }
  return (
    <div className="mt-2.5 space-y-2">
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason, kept in the history"
        aria-label="Reason for ending"
        className={`${inputClass} h-10 text-[13.5px]`}
        autoFocus
      />
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className={buttonClass("quiet", "sm")}>
          Keep
        </button>
        <button
          type="button"
          disabled={pending || reason.trim().length < 3}
          onClick={() => run(`/api/admin/partners/assignments/${assignmentId}`, { body: { action: "end", reason } })}
          className={buttonClass("danger", "sm", "flex-1")}
        >
          End assignment
        </button>
      </div>
      {error ? <p className="text-[12.5px] text-flare">{error}</p> : null}
    </div>
  );
}
