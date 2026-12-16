"use client";

import { useId, useRef, useState } from "react";
import { UploadIcon } from "@/components/icons";
import { useAction } from "@/components/pulse/use-action";
import { Badge, inputClass } from "@/components/pulse/ui";
import { ACCEPTED_FILE_TYPES, MAX_FILE_BYTES } from "@/lib/partners/agents-shared";
import { DOC_LABEL, DOC_TONE } from "@/lib/partners/view";

/**
 * One kind of paper: where it stands, the files sent for it, and an upload
 * that checks size before the file leaves the phone.
 */
export default function PaperSlot({ slot, locked }) {
  const inputId = useId();
  const picker = useRef(null);
  const [expiresOn, setExpiresOn] = useState("");
  const [open, setOpen] = useState(slot.state === "rejected" || (slot.required && slot.state === "missing"));
  const [withExpiry, setWithExpiry] = useState(false);
  const { run, error, setError, pending } = useAction();

  async function upload(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("That file is over 5 MB. Take a photo or save a smaller PDF.");
      return;
    }
    const body = new FormData();
    body.set("file", file);
    body.set("kind", slot.value);
    if (expiresOn) body.set("expiresOn", expiresOn);
    const done = await run("/api/partner/documents", { body });
    if (done) setOpen(false);
    if (picker.current) picker.current.value = "";
  }

  const canUpload = !locked && slot.state !== "verified";

  return (
    <article className="rounded-3xl bg-mist-card p-4 ring-1 ring-haze">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{slot.label}</p>
          <p className="mt-0.5 text-[12.5px] leading-snug text-graphite-mute">{slot.hint}</p>
        </div>
        <Badge tone={DOC_TONE[slot.state]}>{DOC_LABEL[slot.state]}</Badge>
      </div>

      {slot.files.length ? (
        <ul className="mt-3 space-y-2">
          {slot.files.map((file) => (
            <PaperFile key={file.id} file={file} />
          ))}
        </ul>
      ) : null}

      {canUpload && !open ? (
        <button type="button" onClick={() => setOpen(true)} className="tap mt-3 text-[13px] font-semibold text-iris">
          {slot.files.length ? "Add another file" : "Upload"}
        </button>
      ) : null}

      {canUpload && open ? (
        <div className="rise-in mt-3 space-y-2">
          <input
            ref={picker}
            id={inputId}
            type="file"
            accept={ACCEPTED_FILE_TYPES}
            className="sr-only"
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <label
            htmlFor={inputId}
            aria-disabled={pending}
            className={`tap flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl text-[14.5px] font-semibold ${
              slot.state === "rejected"
                ? "bg-night text-night-text"
                : "border-2 border-dashed border-haze-strong bg-mist text-graphite hover:border-iris hover:text-iris"
            } ${pending ? "pointer-events-none opacity-60" : ""}`}
          >
            <UploadIcon size={17} />
            {pending ? "Uploading…" : slot.state === "rejected" ? "Send a new copy" : "Choose photo or PDF"}
          </label>
          {withExpiry ? (
            <label htmlFor={`${inputId}-exp`} className="block text-[12.5px] font-medium text-graphite-mute">
              Expiry date
              <input
                id={`${inputId}-exp`}
                type="date"
                value={expiresOn}
                onChange={(e) => setExpiresOn(e.target.value)}
                className={`${inputClass} mt-1 h-11`}
              />
            </label>
          ) : (
            <button type="button" onClick={() => setWithExpiry(true)} className="text-[12.5px] font-medium text-graphite-mute">
              Has an expiry date? Add it first
            </button>
          )}
          {error ? <p className="text-[13px] font-medium text-flare">{error}</p> : null}
        </div>
      ) : null}
    </article>
  );
}

function PaperFile({ file }) {
  const { run, error, pending } = useAction();
  return (
    <li className="rounded-2xl bg-mist px-3.5 py-2.5">
      <div className="flex items-center gap-3">
        <a
          href={`/api/partner/documents/${file.id}`}
          target="_blank"
          rel="noopener"
          className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-graphite underline-offset-2 hover:underline"
        >
          {file.fileName}
        </a>
        <span className="shrink-0 text-[12px] text-graphite-faint">{file.size}</span>
        {file.status === "pending" ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(`/api/partner/documents/${file.id}`, { method: "DELETE" })}
            className="shrink-0 text-[12.5px] font-semibold text-flare disabled:opacity-50"
          >
            Remove
          </button>
        ) : null}
      </div>
      <p className="mt-0.5 text-[12px] text-graphite-faint">
        Sent {file.uploaded}
        {file.expires ? ` · expires ${file.expires}` : ""}
      </p>
      {file.status === "rejected" && file.reviewNote ? (
        <p className="mt-1.5 text-[12.5px] font-medium text-flare">Why: {file.reviewNote}</p>
      ) : null}
      {error ? <p className="mt-1 text-[12.5px] text-flare">{error}</p> : null}
    </li>
  );
}
