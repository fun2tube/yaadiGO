"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const KEY = "yg_consent";
const listeners = new Set();

function readChoice() {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// The server reads the same answer from a cookie, so a lead or booking is
// reported to the ad platforms only for a visitor who said "Sure".
function writeConsentCookie(value) {
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = value
    ? `${KEY}=${value}; path=/; max-age=31536000; samesite=lax${secure}`
    : `${KEY}=; path=/; max-age=0; samesite=lax${secure}`;
}

/** Forget the visitor's cookie answer so the banner asks again (the Cookies page). */
export function resetCookieChoice() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
  writeConsentCookie("");
  // Tags already loaded stay until the page reloads.
  location.reload();
}

function inject(id, src, inline) {
  if (document.getElementById(id)) return;
  const el = document.createElement("script");
  el.id = id;
  el.async = true;
  if (src) el.src = src;
  if (inline) el.text = inline;
  document.head.appendChild(el);
}

/**
 * Google Tag Manager, GA4, Meta Pixel and Microsoft Clarity, from the IDs in
 * Site settings, loaded only after the visitor accepts cookies.
 *
 * With a GTM ID, only GTM loads and every site event goes to its dataLayer;
 * GA4, Pixel and Clarity are then set up inside GTM, so nothing is counted
 * twice. Without one, the three load directly. With no ID at all there is
 * nothing to ask about, so no cookie banner shows.
 */
export default function TrackingTags({ gtmId, ga4Id, metaPixelId, clarityId }) {
  const pathname = usePathname() || "/";
  const any = Boolean(gtmId || ga4Id || metaPixelId || clarityId);
  // "pending" on the server and in the first paint, so nothing flashes.
  const choice = useSyncExternalStore(subscribe, readChoice, () => "pending");

  useEffect(() => {
    if (!any || choice !== "all") return;
    if (gtmId) {
      window.ygGtm = true;
      inject(
        "yg-gtm",
        null,
        // Consent Mode v2: GTM only ever loads after "Sure", so every
        // Google tag starts with consent granted.
        `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',{ad_storage:'granted',analytics_storage:'granted',ad_user_data:'granted',ad_personalization:'granted'});` +
        `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`,
      );
      return;
    }
    if (ga4Id) {
      inject("yg-ga4-lib", `https://www.googletagmanager.com/gtag/js?id=${ga4Id}`);
      inject("yg-ga4", null, `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${ga4Id}');`);
    }
    if (metaPixelId) {
      inject(
        "yg-pixel",
        null,
        `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${metaPixelId}');fbq('track','PageView');`,
      );
    }
    if (clarityId) {
      inject(
        "yg-clarity",
        null,
        `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${clarityId}");`,
      );
    }
  }, [any, choice, gtmId, ga4Id, metaPixelId, clarityId]);

  function decide(value) {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Storage blocked: the choice lasts for this page.
    }
    writeConsentCookie(value);
    listeners.forEach((fn) => fn());
  }

  if (!any || choice || /^\/(admin|partner|pdf)(\/|$)/.test(pathname)) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookies"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-[60] mx-auto max-w-md rounded-2xl border border-paper-line bg-white p-3.5 text-[#00390a] shadow-2xl sm:bottom-4 sm:left-4 sm:right-auto"
    >
      <p className="text-[13px] leading-snug">
        Can we use cookies to see which ads and pages work? It helps us show you better trips.{" "}
        <Link href="/cookies" className="font-semibold underline underline-offset-2">
          Cookies
        </Link>
      </p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={() => decide("all")} className="rounded-full bg-[#00390a] px-4 py-2 text-[13px] font-bold text-white active:scale-95">
          Sure
        </button>
        <button type="button" onClick={() => decide("essential")} className="rounded-full border border-paper-line px-4 py-2 text-[13px] font-bold active:scale-95">
          Only essential
        </button>
      </div>
    </div>
  );
}
