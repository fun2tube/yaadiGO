import LegalDoc from "@/components/legal-doc";
import { ORG_LEGAL_NAME, CONTACT } from "@/lib/site";
import { POLICY_TEMPLATES, policyLines } from "@/lib/partners/offers-shared";

// DRAFT, Dec 2026, for lawyer and CA review. The three policies below are read
// straight from POLICY_TEMPLATES, so this page always matches what partner
// trips actually use. Refund timing is left to the payment provider and the
// bank on purpose: confirm the real timing with Razorpay before adding a
// number here.

export const metadata = {
  title: "Cancellations & Refunds",
  description:
    "How cancelling a YaadiGo trip works: the three cancellation policies for partner trips, what comes back, and how refunds are paid.",
  alternates: { canonical: "/refunds" },
};

const replyTo = CONTACT.email ?? CONTACT.corporateEmail;

const sections = [
  {
    heading: "Which policy applies to your trip",
    paragraphs: [
      "Every partner trip on YaadiGo follows one of the three policies below. Group trips that YaadiGo runs itself follow the Standard policy. The one for your date is shown before you pay and again on your ticket. The share that comes back is worked out on what you have paid so far, not on the full trip price. If you paid ₹2,000 to book and the policy gives 25% back that day, that is ₹500. The payment company's charge on your payment is then taken off, and the amount is shown before you ask.",
    ],
  },
  ...POLICY_TEMPLATES.map((policy) => ({
    heading: `${policy.label} policy`,
    list: policyLines(policy),
  })),
  {
    heading: "How to cancel",
    paragraphs: [
      replyTo
        ? `Booked and paid on the website: open your ticket from My trips and press "Ask to cancel this booking". It shows what the policy gives back. We check every request and reply; your booking stays until then. For any other booking, message us on WhatsApp or write to ${replyTo} with your ticket link. The day you ask is the date that counts for the policy.`
        : "Booked and paid on the website: open your ticket from My trips and press \"Ask to cancel this booking\". It shows what the policy gives back. We check every request and reply; your booking stays until then. For any other booking, message us on WhatsApp with your ticket link. The day you ask is the date that counts for the policy.",
    ],
  },
  {
    heading: "How refunds are paid",
    list: [
      "What you paid to YaadiGo online comes back to the same card, UPI account or bank account you paid from.",
      "What you paid to the travel company directly is refunded by them, under the same policy. We follow up with them for you if it is late.",
      "Offer and code discounts are not paid out in cash. The refund is worked out on what you actually paid.",
      "Once a refund is sent, your bank or card company decides how long it takes to show in your account.",
    ],
  },
  {
    heading: "If the trip is changed or cancelled by us or the travel company",
    paragraphs: [
      "If a departure is called off, you can move to another date or take a full refund of everything you paid, with nothing taken off. If weather, a road closure or an official advisory changes part of the trip, the travel company will keep it as close to what you booked as conditions allow.",
    ],
  },
  {
    heading: "Custom and corporate trips",
    paragraphs: [
      "Trips we plan for you, and corporate bookings, follow the cancellation terms on your own quote and booking confirmation, as set out in our Terms & Booking Conditions.",
    ],
  },
];

export default function RefundsPage() {
  return (
    <LegalDoc
      eyebrow="Legal"
      title="Cancellations & Refunds"
      intro={`Plans change. This page explains what happens when you cancel a trip booked with ${ORG_LEGAL_NAME}, in plain words.`}
      sections={sections}
    />
  );
}
