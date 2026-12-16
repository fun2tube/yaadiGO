"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImageField } from "@/components/cms/media-picker";
import { getImage } from "@/lib/media";
import { CATEGORIES, POST_STATUSES, slugify } from "@/lib/blog/shared";

const field =
  "w-full rounded-lg border border-paper-line bg-card px-3 py-2 text-[13.5px] text-paper-text focus:border-accent focus:outline-none disabled:opacity-70";
const label = "mb-1 block text-[12px] font-semibold text-paper-text-faint";

const BLANK = {
  title: "",
  slug: "",
  excerpt: "",
  category: "guides",
  tags: "",
  cover: "",
  coverAlt: "",
  author: "",
  bodyText: "",
  faqsText: "",
  status: "draft",
  date: "",
  seoTitle: "",
  seoDescription: "",
};

function Count({ value, max }) {
  const n = value.length;
  return <span className={`ml-1 font-normal ${n > max ? "text-danger" : ""}`}>{n}/{max}</span>;
}

/**
 * Write or edit one blog post. The body is plain text with three marks
 * (## heading, - bullet, > note) so nobody needs to learn an editor; the
 * article page turns it into headings, lists and a callout.
 */
export default function PostEditor({ initial, canWrite }) {
  const router = useRouter();
  const [form, setForm] = useState({ ...BLANK, ...(initial ?? {}) });
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const set = (k) => (e) => {
    const value = e.target.value;
    setSaved(false);
    setForm((f) => {
      const next = { ...f, [k]: value };
      if (k === "title" && !slugTouched) next.slug = slugify(value);
      return next;
    });
  };

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/blog", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, previousSlug: initial?.slug ?? null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? "That didn't save. Try again.");
      setSaved(true);
      if (data.post.slug !== initial?.slug) router.replace(`/admin/blog/${data.post.slug}`);
      else router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const coverValue = form.cover ? { url: form.cover, alt: form.coverAlt } : null;
  const live = initial?.status === "published" && initial?.slug;

  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset disabled={!canWrite || busy} className="space-y-4 rounded-2xl border border-paper-line bg-card p-4 sm:p-5">
        <div>
          <label className={label} htmlFor="p-title">Title</label>
          <input id="p-title" className={`${field} text-[16px] font-semibold`} value={form.title} onChange={set("title")} required minLength={4} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="p-slug">Address</label>
            <div className="flex items-center gap-1 text-[12.5px] text-paper-text-faint">
              <span>/blog/</span>
              <input
                id="p-slug"
                className={field}
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  set("slug")(e);
                }}
              />
            </div>
            {initial?.slug && form.slug !== initial.slug && (
              <p className="mt-1 text-[11.5px] text-paper-text-faint">The old address will send readers to the new one.</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="p-cat">Category</label>
              <select id="p-cat" className={field} value={form.category} onChange={set("category")}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="p-date">Date</label>
              <input id="p-date" type="date" className={field} value={form.date} onChange={set("date")} />
            </div>
          </div>
        </div>
        <div>
          <label className={label} htmlFor="p-excerpt">Short summary <Count value={form.excerpt} max={300} /></label>
          <textarea id="p-excerpt" rows={2} className={field} value={form.excerpt} onChange={set("excerpt")} />
        </div>
        <div>
          <span className={label}>Cover photo</span>
          <ImageField
            value={coverValue}
            category="all"
            label="Cover"
            onChange={(v) => {
              setSaved(false);
              const url = v?.url || (v?.id ? getImage(v.id)?.src : "") || "";
              setForm((f) => ({ ...f, cover: url, coverAlt: v ? f.coverAlt || v.alt || "" : "" }));
            }}
          />
          {form.cover && (
            <input className={`${field} mt-2`} placeholder="What the photo shows (for Google and screen readers)" value={form.coverAlt} onChange={set("coverAlt")} />
          )}
        </div>
        <div>
          <label className={label} htmlFor="p-body">Post</label>
          <p className="mb-1.5 text-[11.5px] text-paper-text-faint">
            Blank line between paragraphs. <b>## </b>starts a heading, <b>- </b>a bullet, <b>&gt; </b>a note.
          </p>
          <textarea id="p-body" rows={18} className={`${field} font-mono text-[13px] leading-relaxed`} value={form.bodyText} onChange={set("bodyText")} />
        </div>
        <div>
          <label className={label} htmlFor="p-faqs">Questions (optional)</label>
          <p className="mb-1.5 text-[11.5px] text-paper-text-faint">One per pair of lines: Q: … then A: …. They show at the end and help Google and AI answers.</p>
          <textarea id="p-faqs" rows={4} className={field} value={form.faqsText} onChange={set("faqsText")} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="p-tags">Tags, comma separated</label>
            <input id="p-tags" className={field} value={form.tags} onChange={set("tags")} />
          </div>
          <div>
            <label className={label} htmlFor="p-author">Written by (optional)</label>
            <input id="p-author" className={field} value={form.author} onChange={set("author")} />
          </div>
        </div>
      </fieldset>

      <fieldset disabled={!canWrite || busy} className="space-y-3 rounded-2xl border border-paper-line bg-card p-4 sm:p-5">
        <p className="text-[13px] font-semibold text-paper-text">How it shows on Google</p>
        <div>
          <label className={label} htmlFor="p-seot">Search title <Count value={form.seoTitle} max={70} /></label>
          <input id="p-seot" className={field} placeholder={form.title} value={form.seoTitle} onChange={set("seoTitle")} />
        </div>
        <div>
          <label className={label} htmlFor="p-seod">Search description <Count value={form.seoDescription} max={170} /></label>
          <textarea id="p-seod" rows={2} className={field} placeholder={form.excerpt} value={form.seoDescription} onChange={set("seoDescription")} />
        </div>
      </fieldset>

      {canWrite ? (
        <div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-2xl border border-paper-line bg-card/95 p-3 backdrop-blur">
          <select aria-label="Status" className={`${field} w-auto`} value={form.status} onChange={set("status")}>
            {POST_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <button type="submit" disabled={busy} className="tap inline-flex h-9 items-center rounded-full bg-accent px-5 text-[13px] font-semibold text-white disabled:opacity-60">
            {busy ? "Saving…" : form.status === "published" ? "Save and publish" : "Save"}
          </button>
          {saved && <span className="text-[12.5px] font-semibold text-accent-deep">Saved</span>}
          {error && <span className="text-[12.5px] font-semibold text-danger">{error}</span>}
          {live && (
            <Link href={`/blog/${initial.slug}`} target="_blank" className="ml-auto text-[12.5px] font-semibold text-accent-deep">
              View on site
            </Link>
          )}
        </div>
      ) : (
        <p className="text-[12.5px] text-paper-text-faint">You can read posts but not change them.</p>
      )}
    </form>
  );
}
