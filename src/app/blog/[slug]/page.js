import { notFound, permanentRedirect } from "next/navigation";
import Link from "next/link";
import { formatPostDate } from "@/lib/posts";
import { getPublishedPost, postRedirect, publishedPosts } from "@/lib/blog";
import { categoryLabel, fillPrices, readingMinutes, withoutMarks } from "@/lib/blog/shared";
import { getDestinations, getTrips } from "@/lib/cms/catalogue";
import { relatedPosts, tripsForPost } from "@/lib/site/related";
import TripList, { tripRow } from "@/components/site/trip-list";
import SiteNav from "@/components/site-nav";
import Reveal from "@/components/reveal";
import ScrollProgress from "@/components/scroll-progress";
import SiteFooter from "@/components/site-footer";
import JsonLd from "@/components/json-ld";
import { SITE_URL, SITE_NAME } from "@/lib/site";
import { ChevronIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

/**
 * One block of a post body.
 *
 * A post used to be a flat array of paragraphs, which is fine for three
 * corporate notes and wrong for the decision-query articles the content plan
 * calls for: those need headings a reader can skim to the one section they
 * came for, and lists a search engine or an assistant can lift verbatim.
 *
 * Plain strings still render as paragraphs, so the existing posts are
 * untouched.
 */
/** Text with its [1] marks turned into links to the source list. */
function Cited({ text }) {
  return String(text)
    .split(/(\s*\[\d+\])/)
    .map((part, i) => {
      const n = /\[(\d+)\]/.exec(part)?.[1];
      if (!n) return part;
      return (
        <sup key={i} className="ml-0.5 text-[11px]">
          <a href={`#source-${n}`} className="font-semibold text-[#0b6b25] hover:underline" aria-label={`Source ${n}`}>
            [{n}]
          </a>
        </sup>
      );
    });
}

function Block({ block, rows }) {
  if (typeof block === "string") {
    return (
      <p className="text-[15px] leading-relaxed text-paper-text-muted">
        <Cited text={block} />
      </p>
    );
  }

  if (block.trips) return <TripList trips={block.trips.map((slug) => rows.get(slug)).filter(Boolean)} />;

  if (block.h) {
    return (
      <h2 className="mt-6 font-display text-[21px] font-bold leading-snug text-paper-text">
        {block.h}
      </h2>
    );
  }

  if (block.list) {
    return (
      <ul className="flex flex-col gap-2 pl-1">
        {block.list.map((item) => (
          <li key={item} className="flex gap-2.5 text-[15px] leading-relaxed text-paper-text-muted">
            <span aria-hidden="true" className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-accent-deep" />
            <span>
              <Cited text={item} />
            </span>
          </li>
        ))}
      </ul>
    );
  }

  /* The honest-caveat block. Every one of these articles recommends something,
     and a recommendation without its failure case is marketing. */
  if (block.note) {
    return (
      <p className="rounded-2xl border border-paper-line bg-paper-dim px-5 py-4 text-[14.5px] leading-relaxed text-paper-text-muted">
        <strong className="font-bold text-paper-text">Worth knowing: </strong>
        <Cited text={block.note} />
      </p>
    );
  }

  return null;
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) return {};
  return {
    title: post.seoTitle || post.title,
    description: post.seoDescription || post.excerpt,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: {
      type: "article",
      title: post.seoTitle || post.title,
      description: post.seoDescription || post.excerpt,
      publishedTime: post.date,
      ...(post.cover ? { images: [{ url: post.cover, alt: post.coverAlt ?? post.title }] } : {}),
    },
  };
}

export default async function BlogPostPage({ params }) {
  const { slug } = await params;
  const post = await getPublishedPost(slug);
  if (!post) {
    const moved = await postRedirect(slug);
    if (moved) permanentRedirect(`/blog/${moved}`);
    notFound();
  }
  const [all, group, customised] = await Promise.all([publishedPosts(), getTrips(), getDestinations()]);
  const trips = [...group, ...customised];
  const rows = new Map(trips.map((t) => [t.slug, tripRow(t)]));
  const fill = (text) => fillPrices(text, (s) => rows.get(s)?.price);
  const body = post.body.map((b) =>
    typeof b === "string" ? fill(b) : b.list ? { ...b, list: b.list.map(fill) } : b.note ? { ...b, note: fill(b.note) } : b
  );
  // The trips this guide leads to, unless the guide already lists them itself.
  const listed = new Set(post.body.flatMap((b) => b?.trips ?? []));
  const matching = tripsForPost(post, trips, 4).filter((t) => !listed.has(t.slug)).map(tripRow);
  const same = relatedPosts(post, all);
  const more = same.length ? same : all.filter((p) => p.slug !== post.slug && p.category === post.category).slice(0, 3);

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.title,
    description: post.seoDescription || post.excerpt,
    datePublished: post.date,
    dateModified: post.updatedAt ? String(post.updatedAt).slice(0, 10) : post.date,
    // Google's Article result needs an image; fall back to the post's share card.
    image: post.cover ? (post.cover.startsWith("/") ? `${SITE_URL}${post.cover}` : post.cover) : `${SITE_URL}/blog/${post.slug}/opengraph-image`,
    articleSection: categoryLabel(post.category),
    ...(post.tags?.length ? { keywords: post.tags.join(", ") } : {}),
    author: post.author ? { "@type": "Person", name: post.author } : { "@type": "Organization", name: SITE_NAME },
    publisher: { "@id": `${SITE_URL}/#organization` },
    mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
    ...(post.sources?.length ? { citation: post.sources.map((s) => ({ "@type": "WebPage", name: s.label, url: s.url })) } : {}),
  };

  /**
   * FAQPage schema.
   *
   * This is the one piece of markup that decides whether an AI assistant can
   * quote the answer when somebody asks it out loud — and spoken questions are
   * exactly the phrasing these blocks are written in. Emitted only when the
   * post actually carries questions, because an empty FAQPage is a structured
   * -data error rather than a neutral no-op.
   */
  const faqs = (post.faqs ?? []).map((f) => ({ q: f.q, a: withoutMarks(fill(f.a)) }));
  const faqSchema = faqs.length
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      }
    : null;

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog` },
      { "@type": "ListItem", position: 3, name: post.title, item: `${SITE_URL}/blog/${post.slug}` },
    ],
  };

  return (
    <>
      <JsonLd data={articleSchema} />
      <JsonLd data={breadcrumbSchema} />
      {faqSchema && <JsonLd data={faqSchema} />}
      <ScrollProgress />
      <Reveal />
      <SiteNav />
      <main className="pt-[84px]">
        <article className="mx-auto max-w-2xl px-6 py-16 sm:px-10 sm:py-20">
          <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1.5 text-[12.5px] text-paper-text-faint">
            <Link href="/blog" className="hover:text-paper-text">Blog</Link>
            <ChevronIcon size={11} />
            <span className="truncate text-paper-text-muted">{post.title}</span>
          </nav>
          <h1 className="font-display text-[28px] font-medium leading-[1.25] text-paper-text sm:text-[34px]">
            {post.title}
          </h1>
          <p className="mt-3 text-[13px] text-paper-text-faint">
            <span className="font-semibold text-[#b3160b]">{categoryLabel(post.category)}</span> ·{" "}
            <time dateTime={post.date}>{formatPostDate(post.date)}</time> · {readingMinutes(post)} min read
 · {post.author || SITE_NAME}
          </p>
          {post.cover && (
            // eslint-disable-next-line @next/next/no-img-element -- covers come from the media library or a URL set in admin
            <img src={post.cover} alt={post.coverAlt ?? ""} className="mt-6 aspect-[16/9] w-full rounded-[24px] object-cover" />
          )}
          <div className="mt-8 flex flex-col gap-4">
            {body.map((block, i) => (
              <Block key={i} block={block} rows={rows} />
            ))}
          </div>

          {faqs.length > 0 && (
            <section className="mt-12 border-t border-paper-line pt-8">
              <h2 className="font-display text-[20px] font-bold text-paper-text">
                Common questions
              </h2>
              <dl className="mt-5 flex flex-col gap-5">
                {faqs.map((item) => (
                  <div key={item.q}>
                    <dt className="text-[14.5px] font-bold text-paper-text">{item.q}</dt>
                    <dd className="mt-1.5 text-[14.5px] leading-relaxed text-paper-text-muted">
                      {item.a}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {matching.length > 0 && (
            <section className="mt-12 border-t border-paper-line pt-8">
              <h2 className="font-display text-[20px] font-bold text-paper-text">Trips that match this guide</h2>
              <div className="mt-4">
                <TripList trips={matching} />
              </div>
            </section>
          )}

          {post.sources?.length > 0 && (
            <section className="mt-12 border-t border-paper-line pt-8">
              <h2 className="font-display text-[18px] font-bold text-paper-text">Sources</h2>
              <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-[13.5px] leading-relaxed text-paper-text-muted">
                {post.sources.map((s, i) => (
                  <li key={s.url} id={`source-${i + 1}`} className="scroll-mt-28">
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium text-[#0b6b25] hover:underline">
                      {s.label}
                    </a>
                    {s.read ? `, read ${s.read}` : ""}
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-[13px] text-paper-text-faint">Roads, fees and rules change. Check the official page before you travel.</p>
            </section>
          )}

          {more.length > 0 && (
            <section className="mt-12 border-t border-paper-line pt-8">
              <h2 className="font-display text-[18px] font-bold text-paper-text">More to read</h2>
              <ul className="mt-4 flex flex-col gap-3">
                {more.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/blog/${p.slug}`} className="text-[15px] font-semibold text-[#0b6b25] hover:underline">
                      {p.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
