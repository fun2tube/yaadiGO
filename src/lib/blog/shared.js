// Blog posts written in admin. Safe for the browser: no database here.
//
// A post body is a list of blocks: a string (paragraph), { h } (heading),
// { list } (bullets), { note } (the honest caveat) or { trips } (trip slugs). In admin it is edited
// as plain text and turned into blocks on save:
//   ## Heading
//   - bullet
//   > note
//   ::trips slug, slug      a live list of trips with today's prices
//   anything else, split by blank lines, is a paragraph.

export const CATEGORIES = [
  { value: "guides", label: "Guides" },
  { value: "trending", label: "Trending" },
  { value: "stories", label: "Stories" },
  { value: "journals", label: "Journals" },
  { value: "corporate", label: "Corporate" },
];

export const POST_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "hidden", label: "Hidden" },
];

export function categoryLabel(value) {
  return CATEGORIES.find((c) => c.value === value)?.label ?? "Guides";
}

export function slugify(text) {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}

export function textToBody(text) {
  const blocks = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) blocks.push(para.join(" ").trim());
    para = [];
  };
  const flushList = () => {
    if (list?.length) blocks.push({ list });
    list = null;
  };
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
    } else if (line.startsWith("## ") || line.startsWith("# ")) {
      flushPara();
      flushList();
      blocks.push({ h: line.replace(/^#+\s*/, "") });
    } else if (/^[-*•]\s+/.test(line)) {
      flushPara();
      (list ??= []).push(line.replace(/^[-*•]\s+/, ""));
    } else if (line.startsWith("::trips ")) {
      flushPara();
      flushList();
      blocks.push({ trips: line.slice(8).split(",").map((s) => s.trim()).filter(Boolean) });
    } else if (line.startsWith("> ")) {
      flushPara();
      flushList();
      blocks.push({ note: line.slice(2).trim() });
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return blocks.filter((b) => (typeof b === "string" ? b : true));
}

export function bodyToText(body = []) {
  return body
    .map((b) => {
      if (typeof b === "string") return b;
      if (b.h) return `## ${b.h}`;
      if (b.list) return b.list.map((item) => `- ${item}`).join("\n");
      if (b.note) return `> ${b.note}`;
      if (b.trips) return `::trips ${b.trips.join(", ")}`;
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

/** "Q: …" / "A: …" pairs, one per line. */
export function textToFaqs(text) {
  const faqs = [];
  let current = null;
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (/^q:/i.test(line)) {
      current = { q: line.slice(2).trim(), a: "" };
      faqs.push(current);
    } else if (/^a:/i.test(line) && current) {
      current.a = line.slice(2).trim();
    } else if (line && current) {
      current.a = `${current.a} ${line}`.trim();
    }
  }
  return faqs.filter((f) => f.q && f.a);
}

export function faqsToText(faqs = []) {
  return faqs.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n");
}

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** What admin sent, made safe. Returns { post } or { error }. */
export function cleanPost(input = {}) {
  const title = str(input.title, 160);
  if (title.length < 4) return { error: "Give the post a title." };
  const slug = slugify(input.slug || title);
  if (!slug) return { error: "The address needs letters or numbers." };
  if (slug === "new") return { error: "Pick another address; that one is taken by the editor." };
  const body = Array.isArray(input.body) ? input.body : textToBody(input.bodyText);
  const status = POST_STATUSES.some((s) => s.value === input.status) ? input.status : "draft";
  if (status === "published" && !body.length) return { error: "Write the post before publishing it." };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "") ? input.date : new Date().toISOString().slice(0, 10);
  const cover = str(input.cover, 500);
  return {
    post: {
      slug,
      title,
      excerpt: str(input.excerpt, 300),
      category: CATEGORIES.some((c) => c.value === input.category) ? input.category : "guides",
      tags: (Array.isArray(input.tags) ? input.tags : String(input.tags ?? "").split(","))
        .map((t) => str(t, 40))
        .filter(Boolean)
        .slice(0, 8),
      cover: cover && /^(https:\/\/|\/)/.test(cover) ? cover : null,
      coverAlt: str(input.coverAlt, 200) || null,
      author: str(input.author, 80) || null,
      body,
      faqs: Array.isArray(input.faqs) ? input.faqs : textToFaqs(input.faqsText),
      status,
      date,
      seoTitle: str(input.seoTitle, 70) || null,
      seoDescription: str(input.seoDescription, 170) || null,
    },
  };
}

/** The amount a "{{price:slug}}" in a post stands for, from the live catalogue. */
export function fillPrices(text, priceOf) {
  return String(text ?? "").replace(/\{\{price:([a-z0-9-]+)\}\}/g, (_, slug) => {
    const price = priceOf(slug);
    return price ? `₹${Math.round(price).toLocaleString("en-IN")}` : "the price on its trip page";
  });
}

/** Text for a search engine: no [1] marks. */
export const withoutMarks = (text) => String(text ?? "").replace(/\s*\[\d+\]/g, "");

/** Minutes to read at about 200 words a minute. */
export function readingMinutes(post) {
  const words = bodyToText(post.body ?? []).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
