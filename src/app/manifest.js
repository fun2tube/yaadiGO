import { SITE_NAME, ORG_LEGAL_NAME } from "@/lib/site";
import { siteManifest } from "@/lib/pwa/manifests";

export const dynamic = "force-static";

/**
 * Web app manifest.
 *
 * `/manifest.webmanifest` was 404ing, so Android offered no "add to home
 * screen" and the installed icon fell back to a screenshot of the page. For a
 * travel site in India — where a large share of visits are a returning
 * customer checking their trip on a mid-range Android — a home-screen icon is
 * a cheap retention win.
 *
 * Colours match the `themeColor` in the root layout's viewport export so the
 * address bar and the splash screen agree with each other.
 */
export default function manifest() {
  return siteManifest({ name: `${SITE_NAME} — ${ORG_LEGAL_NAME}`, shortName: SITE_NAME });
}
