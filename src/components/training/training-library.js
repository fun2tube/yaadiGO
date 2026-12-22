"use client";

import { useState } from "react";
import { CheckIcon, LinkIcon, WhatsAppIcon } from "@/components/icons";
import { shareText } from "@/lib/training-shared";

/**
 * The training videos as cards. Nothing from YouTube loads until someone
 * presses play, so the page stays light on a phone. Each card can copy its
 * link or open WhatsApp with it, which is how the team sends a video to a
 * traveller or a partner.
 */
export default function TrainingLibrary({ sections }) {
  return (
    <div className="space-y-10">
      {sections
        .filter((section) => section.videos.length > 0)
        .map((section) => (
          <section key={section.title}>
            <h2 className="font-display text-[18px] font-bold text-paper-text">{section.title}</h2>
            {section.note ? <p className="mt-1 max-w-[64ch] text-[13px] text-paper-text-muted">{section.note}</p> : null}
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {section.videos.map((video) => (
                <TrainingCard key={video.id} video={video} />
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

function TrainingCard({ video }) {
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = video.link;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this link", link.url);
    }
  }

  return (
    <article className="overflow-hidden rounded-3xl bg-card ring-1 ring-paper-line">
      <div className="relative aspect-[9/16] max-h-[420px] w-full overflow-hidden bg-accent-deep">
        {link && playing ? (
          <iframe
            src={link.embed}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="absolute inset-0 size-full"
          />
        ) : link ? (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="tap group absolute inset-0 size-full"
            aria-label={`Play ${video.title}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={link.poster} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-80" />
            <span className="absolute inset-0 bg-gradient-to-t from-accent-deep/90 via-accent-deep/20 to-transparent" />
            <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent-bright text-accent-deep shadow-lg transition group-hover:scale-105">
              <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
            </span>
            <Label video={video} />
          </button>
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold text-white/85">Coming soon</span>
            <Label video={video} />
          </div>
        )}
      </div>
      <div className="p-4">
        <p className="text-[13px] leading-relaxed text-paper-text-muted">{video.summary}</p>
        {link ? (
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={copy} className="tap inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent-soft px-3 text-[13px] font-semibold text-accent-deep">
              {copied ? <CheckIcon size={15} /> : <LinkIcon size={15} />}
              {copied ? "Copied" : "Copy link"}
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText(video))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="tap inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#25d366] px-3 text-[13px] font-semibold text-white"
            >
              <WhatsAppIcon size={15} />
              Share
            </a>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function Label({ video }) {
  return (
    <span className="absolute inset-x-0 bottom-0 p-4 text-left">
      <span className="block text-[11px] font-bold uppercase tracking-wide text-accent-bright">{video.who}</span>
      <span className="mt-0.5 block font-display text-[19px] font-bold leading-tight text-white">{video.title}</span>
    </span>
  );
}
