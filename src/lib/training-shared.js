import { toEmbed } from "@/lib/video";

/**
 * The training videos: one per kind of user, made in Hinglish and kept on
 * YouTube as Unlisted. The admin pastes each link in once it is uploaded;
 * until then the card says it is coming.
 *
 * `for` lists who sees the video as their own. `share` marks the ones staff
 * and partners send to people outside YaadiGo (travellers, companies, agents),
 * so those show in a "Share" row for everyone who talks to them.
 */
export const TRAINING_VIDEOS = [
  {
    id: "traveller",
    title: "Book a trip on YaadiGo",
    who: "Travellers",
    summary: "Find a trip with Yaadi chat or filters, book slots like a ticket, pay the booking amount, use offers, save trips, write a review and ask for a custom trip.",
    for: [],
    share: true,
  },
  {
    id: "corporate",
    title: "YaadiGo for companies",
    who: "Corporates",
    summary: "Offsites, MICE and the travel desk: send a brief from the Corporate page and see what the YaadiGo team does next.",
    for: [],
    share: true,
  },
  {
    id: "partner",
    title: "Grow with the YaadiGo Partner app",
    who: "Travel partners",
    summary: "Join, upload papers, accept the trip agreement, add departures with prices and policies, track bookings and money, buy leads and connect your website and CRM.",
    for: ["partner"],
    share: true,
  },
  {
    id: "team",
    title: "Team app basics",
    who: "Every team member",
    summary: "Install the app, check in from Office or WFH, use My day, turn on phone alerts and read your attendance.",
    for: ["*"],
  },
  {
    id: "admin",
    title: "Run YaadiGo as admin",
    who: "Admin",
    summary: "Two-step sign-in, the smart home and ask box, approving partners and departures, settling money, payment and tracking settings, team roles and security.",
    for: ["admin"],
  },
  {
    id: "sales",
    title: "Turn leads into bookings",
    who: "Sales",
    summary: "The lead inbox, the real-lead check, the lead board, AI quotes on WhatsApp or PDF, payment links and UPI QR, selling leads to agents and the customer timeline.",
    for: ["sales", "manager", "bd"],
  },
  {
    id: "ops",
    title: "Keep every trip on track",
    who: "Operations",
    summary: "Edit and publish trips in Trip studio, manage departures and slots, set the trip captain, confirm slot requests and settle with partners after the trip.",
    for: ["ops", "manager", "accounts"],
  },
  {
    id: "marketing",
    title: "Bring travellers in",
    who: "Marketing",
    summary: "Blog, offers and coupons, home promos and the ticker, reviews, SEO pages and tracking checks.",
    for: ["marketing"],
  },
];

export const TRAINING_IDS = TRAINING_VIDEOS.map((video) => video.id);

/** One saved link → a clean watch URL and its player, or null. */
export function trainingLink(url) {
  const embed = toEmbed(url);
  if (!embed || embed.kind !== "youtube") return null;
  const id = embed.src.match(/embed\/([A-Za-z0-9_-]+)/)?.[1];
  if (!id) return null;
  return {
    url: `https://youtu.be/${id}`,
    embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`,
    poster: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  };
}

/**
 * Check what the admin typed. Empty clears a video. Anything that is not a
 * YouTube link is refused, so a typo never reaches a partner as a dead link.
 */
export function cleanTrainingLinks(input) {
  const links = {};
  for (const id of TRAINING_IDS) {
    const raw = typeof input?.[id] === "string" ? input[id].trim() : "";
    if (!raw) continue;
    const link = trainingLink(raw);
    if (!link) {
      const video = TRAINING_VIDEOS.find((v) => v.id === id);
      return { error: `The link for "${video.title}" isn't a YouTube link.` };
    }
    links[id] = link.url;
  }
  return { links };
}

function withLinks(videos, links) {
  return videos.map((video) => ({ ...video, link: trainingLink(links?.[video.id]) }));
}

/**
 * What a staff member sees: their own videos first, then the ones they share
 * with travellers, companies and partners. An admin sees every video.
 */
export function trainingForStaff(role, links) {
  const all = withLinks(TRAINING_VIDEOS, links);
  if (role === "admin") return { mine: all.filter((v) => !v.share), share: all.filter((v) => v.share) };
  const mine = all.filter((v) => !v.share && (v.for.includes("*") || v.for.includes(role)));
  return { mine, share: all.filter((v) => v.share) };
}

/** A partner sees their own video and the traveller one to send customers. */
export function trainingForPartner(links) {
  const all = withLinks(TRAINING_VIDEOS, links);
  return {
    mine: all.filter((v) => v.for.includes("partner")),
    share: all.filter((v) => v.id === "traveller"),
  };
}

/** The WhatsApp message a Share button opens. */
export function shareText(video) {
  return `${video.title} (YaadiGo, ${video.who}): ${video.link?.url ?? ""}`.trim();
}
