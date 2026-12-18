import LegalDoc from "@/components/legal-doc";
import CookieChoiceButton from "@/components/cookie-choice-button";
import { withShareCard } from "@/lib/seo/page-meta";

// DRAFT, Dec 2026, for lawyer review. Written against what tracking-tags.js
// and the visit counter actually do; update it if a tag is added or removed.

export const metadata = withShareCard({
  title: "Cookies",
  description: "The cookies YaadiGo uses, what each one is for, and how to change your choice.",
  alternates: { canonical: "/cookies" },
});

const sections = [
  {
    heading: "Your choice",
    paragraphs: [
      "The first time you visit, we ask whether we can use cookies to see which ads and pages work. \"Sure\" turns on the measurement tools below. \"Only essential\" keeps them off, and the site works the same either way. We remember your answer in your browser for a year.",
    ],
  },
  {
    heading: "Always on",
    list: [
      "yg_sid: a random visit code that expires after 30 minutes without activity, so our own visit counter can tell which pages one visit included.",
      "yg_consent: remembers your answer to the cookie question.",
      "Saved trips and your visitor code are kept in your browser's storage, not sent anywhere until you use them.",
      "Staff who sign in to the admin area get a sign-in cookie; visitors never do.",
    ],
  },
  {
    heading: "Only if you say \"Sure\"",
    list: [
      "Google Tag Manager and Google Analytics: count visits and see which pages and ads lead to enquiries.",
      "Meta Pixel: tells Meta which of our Instagram and Facebook ads led to an enquiry or a booking.",
      "Microsoft Clarity: shows how pages are used, such as where people click and how far they scroll, so we can fix what is confusing.",
      "When one of these is on and you send an enquiry or pay for a booking, we also tell Meta and Google from our server, with your email and phone number scrambled (hashed) so they can match it but not read it.",
    ],
  },
  {
    heading: "More detail",
    paragraphs: [
      "Our Privacy Policy explains what we collect, why, and how to ask us to delete it.",
    ],
  },
];

export default function CookiesPage() {
  return (
    <LegalDoc
      eyebrow="Legal"
      title="Cookies"
      intro="A short list of the cookies on this site, what each one does, and how to change your mind."
      sections={sections}
    >
      <CookieChoiceButton />
    </LegalDoc>
  );
}
