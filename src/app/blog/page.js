import Link from "next/link";
import SiteNav from "@/components/site-nav";
import Reveal from "@/components/reveal";
import SiteFooter from "@/components/site-footer";
import JsonLd from "@/components/json-ld";
import { publishedPosts } from "@/lib/blog";
import { CATEGORIES, categoryLabel, readingMinutes } from "@/lib/blog/shared";
import { formatPostDate } from "@/lib/posts";
import { SITE_URL } from "@/lib/site";
import { breadcrumbSchema, withShareCard } from "@/lib/seo/page-meta";

export const dynamic = "force-dynamic";

export const metadata = withShareCard({
  title: { absolute: "YaadiGo Blog: Trip Guides, Travel Stories & Straight Answers" },
  description:
    "Where and when to go, what's trending, and stories from the road. Straight answers before you book your next trip in India or abroad.",
  alternates: { canonical: "/blog" },
});

const TONES = ["bg-[#ffb21f] text-[#00390a]", "bg-[#0b6b25] text-white", "bg-[#b3160b] text-white", "bg-[#00390a] text-[#ffb21f]"];

function Cover({ post, i, big = false }) {
  if (post.cover) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- covers come from the media library or a URL set in admin
      <img
        src={post.cover}
        alt={post.coverAlt ?? ""}
        loading={big ? "eager" : "lazy"}
        className={`w-full object-cover ${big ? "aspect-[16/9]" : "aspect-[4/3]"}`}
      />
    );
  }
  return (
    <div className={`flex w-full items-end p-5 ${big ? "aspect-[16/9]" : "aspect-[4/3]"} ${TONES[i % TONES.length]}`}>
      <span className="font-display text-[22px] font-extrabold leading-tight opacity-90">{categoryLabel(post.category)}</span>
    </div>
  );
}

export default async function BlogIndexPage({ searchParams }) {
  const params = (await searchParams) ?? {};
  const all = await publishedPosts();
  const cat = CATEGORIES.some((c) => c.value === params.c) ? params.c : null;
  const posts = cat ? all.filter((p) => p.category === cat) : all;
  const used = new Set(all.map((p) => p.category));
  const [lead, ...rest] = posts;

  const listSchema = {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: "YaadiGo Blog",
    url: `${SITE_URL}/blog`,
    blogPost: all.slice(0, 20).map((p) => ({
      "@type": "BlogPosting",
      headline: p.title,
      datePublished: p.date,
      url: `${SITE_URL}/blog/${p.slug}`,
    })),
  };

  return (
    <>
      <JsonLd data={listSchema} />
      <JsonLd data={breadcrumbSchema([["Blog", "/blog"]])} />
      <Reveal />
      <SiteNav />
      <main className="min-h-screen bg-[#f7f5ef] px-4 pb-24 pt-24 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <p className="text-[12px] font-extrabold uppercase tracking-widest text-[#0b6b25]">The YaadiGo blog</p>
          <h1 className="mt-1 font-display text-[40px] font-extrabold leading-[0.98] text-[#00390a] sm:text-[60px]">Trending trips, stories and straight answers.</h1>

          <nav aria-label="Categories" className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1">
            <Link
              href="/blog"
              className={`tap shrink-0 rounded-full px-4 py-2 text-[13.5px] font-bold ring-1 ${!cat ? "bg-[#00390a] text-[#ffb21f] ring-[#00390a]" : "bg-white text-[#00390a] ring-[#00390a]/15"}`}
            >
              All
            </Link>
            {CATEGORIES.filter((c) => used.has(c.value)).map((c) => (
              <Link
                key={c.value}
                href={`/blog?c=${c.value}`}
                className={`tap shrink-0 rounded-full px-4 py-2 text-[13.5px] font-bold ring-1 ${cat === c.value ? "bg-[#00390a] text-[#ffb21f] ring-[#00390a]" : "bg-white text-[#00390a] ring-[#00390a]/15"}`}
              >
                {c.label}
              </Link>
            ))}
          </nav>

          {!lead ? (
            <p className="mt-10 text-[15px] text-[#4d5a51]">Nothing here yet. New posts show up as soon as they are published.</p>
          ) : (
            <>
              <Link href={`/blog/${lead.slug}`} className="group mt-8 grid overflow-hidden rounded-[28px] bg-white ring-1 ring-[#00390a]/10 md:grid-cols-[1.3fr_1fr]">
                <Cover post={lead} i={0} big />
                <div className="flex flex-col justify-center p-6 sm:p-8">
                  <p className="text-[12px] font-bold uppercase tracking-wider text-[#b3160b]">{categoryLabel(lead.category)}</p>
                  <h2 className="mt-2 font-display text-[26px] font-extrabold leading-tight text-[#00390a] group-hover:underline sm:text-[32px]">{lead.title}</h2>
                  {lead.excerpt && <p className="mt-3 text-[15px] leading-relaxed text-[#4d5a51]">{lead.excerpt}</p>}
                  <p className="mt-4 text-[12.5px] font-semibold text-[#7b857e]">
                    <time dateTime={lead.date}>{formatPostDate(lead.date)}</time> · {readingMinutes(lead)} min read
                  </p>
                </div>
              </Link>

              <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((post, i) => (
                  <li key={post.slug}>
                    <Link href={`/blog/${post.slug}`} className="group flex h-full flex-col overflow-hidden rounded-[24px] bg-white ring-1 ring-[#00390a]/10">
                      <Cover post={post} i={i + 1} />
                      <div className="flex flex-1 flex-col p-5">
                        <p className="text-[11.5px] font-bold uppercase tracking-wider text-[#b3160b]">{categoryLabel(post.category)}</p>
                        <h2 className="mt-1.5 text-[18px] font-bold leading-snug text-[#00390a] group-hover:underline">{post.title}</h2>
                        <p className="mt-auto pt-3 text-[12.5px] font-semibold text-[#7b857e]">
                          <time dateTime={post.date}>{formatPostDate(post.date)}</time> · {readingMinutes(post)} min read
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
