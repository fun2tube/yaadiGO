import { userCan } from "@/lib/crm/schema";
import {
  HomeIcon,
  CompassIcon,
  MapIcon,
  ChatIcon,
  ReceiptIcon,
  UsersIcon,
  RerouteIcon,
  PulseIcon,
  SparkleIcon,
  CalendarIcon,
  ImageIcon,
  LinkIcon,
  StarIcon,
  HotelIcon,
  GridIcon,
  ShieldIcon,
} from "@/components/icons";

/**
 * Every destination in the panel, with the permission that unlocks it.
 *
 * Gating here rather than in each page means a tab can never appear that would
 * 403 when tapped — which reads as a broken app, not as a permission.
 * `primary` marks the five that fit a phone's bottom bar; the rest live in the
 * sidebar and the More sheet.
 */
export const TABS = [
  { href: "/admin", label: "Overview", Icon: HomeIcon, exact: true, permission: null, primary: true },
  { href: "/admin/leads", label: "Leads", Icon: ChatIcon, permission: "leads.read", primary: true },
  { href: "/admin/customers", label: "Customers", Icon: StarIcon, permission: "leads.read" },
  { href: "/admin/bookings", label: "Bookings", Icon: ReceiptIcon, permission: "bookings.read", primary: true },
  { href: "/admin/quotations", label: "Quotes", Icon: SparkleIcon, permission: "quotations.read", primary: true },
  { href: "/admin/operations", label: "Ops", Icon: RerouteIcon, permission: "bookings.read", primary: true },
  // Group tours AND customized trips — one catalogue to the person keeping it
  // up to date. The old "Places" screen redirects here.
  { href: "/admin/trips", label: "Trips", Icon: CompassIcon, permission: "catalogue.read" },
  // Sales price stays from the rate cards, so quotation builders see it too.
  { href: "/admin/hotels", label: "Hotels", Icon: HotelIcon, permission: "catalogue.read", alsoPermission: ["quotations.read"] },
  // Every batch of every group trip: seats, holds, waitlist, traveller list.
  { href: "/admin/departures", label: "Departures", Icon: CalendarIcon, permission: "bookings.read" },
  { href: "/admin/partners", label: "Partners", Icon: UsersIcon, permission: "partners.read" },
  // Accounts pay agents but don't manage them, so this one screen is their way
  // in. Whoever has Partners opens it from there and doesn't need it twice.
  { href: "/admin/partners/money", label: "Partner money", Icon: ReceiptIcon, permission: "invoices.write", hiddenWith: "partners.read" },
  // Secondary, not a primary tab: building pages is an occasional job, and the
  // five thumb-reachable slots belong to the work done every day.
  { href: "/admin/pages", label: "Pages", Icon: MapIcon, permission: "content.write" },
  // Guides, stories and journals: the pages Google and AI answers find first.
  { href: "/admin/blog", label: "Blog", Icon: GridIcon, permission: "content.read", alsoPermission: ["content.write"] },
  // Offer codes for checkout and the home page promo banners.
  { href: "/admin/offers", label: "Offers", Icon: ReceiptIcon, permission: "content.read", alsoPermission: ["content.write"] },
  // Travellers' reviews, approved before they show.
  { href: "/admin/reviews", label: "Reviews", Icon: StarIcon, permission: "content.read", alsoPermission: ["content.write"] },
  // Hotel, trip and activity photos — uploaded once, picked into any quotation.
  { href: "/admin/media", label: "Media", Icon: ImageIcon, permission: "quotations.read", alsoPermission: ["catalogue.read", "content.write"] },
  // Visible to anyone who can read a booking, so sales can answer "has the
  // invoice gone out?" without asking accounts. Only ISSUING is restricted.
  { href: "/admin/invoices", label: "Invoices", Icon: ReceiptIcon, permission: "bookings.read" },
  // Every payment, refund, failed try and link sent, with a download.
  { href: "/admin/payments", label: "Payments", Icon: ReceiptIcon, permission: "bookings.read" },
  { href: "/admin/reports", label: "Reports", Icon: PulseIcon, permission: "reports.read" },
  { href: "/admin/traffic", label: "Traffic", Icon: LinkIcon, permission: "reports.read" },
  // Each team member's sales, follow-ups, attendance and incentive.
  { href: "/admin/staff", label: "Staff", Icon: CalendarIcon, permission: "team.read" },
  { href: "/admin/team", label: "Team", Icon: UsersIcon, permission: "team.read" },
  { href: "/admin/settings", label: "Site settings", Icon: ShieldIcon, permission: "content.read", alsoPermission: ["content.write"] },
];

/**
 * How the sidebar and the More sheet group those destinations.
 *
 * Fifteen links in one column ran past the bottom of a laptop screen, so
 * Team, the last one, sat under the sign-out block where nobody found it.
 * Grouping is display only: every link keeps its own permission above, and a
 * group with nothing this person may open is not drawn at all.
 */
export const GROUPS = [
  { label: null, hrefs: ["/admin"] },
  { label: "Sales", hrefs: ["/admin/leads", "/admin/customers", "/admin/quotations", "/admin/bookings", "/admin/payments"] },
  {
    label: "Trips & operations",
    hrefs: ["/admin/trips", "/admin/departures", "/admin/partners", "/admin/partners/money", "/admin/hotels", "/admin/operations", "/admin/invoices"],
  },
  { label: "Website", hrefs: ["/admin/pages", "/admin/blog", "/admin/offers", "/admin/reviews", "/admin/media"] },
  { label: "Reports", hrefs: ["/admin/reports", "/admin/staff", "/admin/traffic"] },
  { label: "Settings", hrefs: ["/admin/team", "/admin/settings"] },
];

/** Whether this person's menu shows a tab: the sidebar, search and the assistant all ask here. */
export function canOpenTab(user, tab) {
  if (tab.hiddenWith && userCan(user, tab.hiddenWith)) return false;
  return !tab.permission || [tab.permission, ...(tab.alsoPermission ?? [])].some((p) => userCan(user, p));
}

/** Split a list of tabs into the groups above, dropping empty groups. */
export function groupTabs(tabs) {
  return GROUPS.map((group) => ({
    label: group.label,
    tabs: group.hrefs.map((href) => tabs.find((tab) => tab.href === href)).filter(Boolean),
  })).filter((group) => group.tabs.length > 0);
}

/**
 * The label of the group holding the page at this path, or null for Overview
 * and for paths outside the menu. The sidebar opens this group on its own, so
 * the page you are on is always visible.
 */
export function groupForPath(pathname) {
  const group = GROUPS.find(
    (g) => g.label && g.hrefs.some((href) => pathname === href || pathname.startsWith(`${href}/`))
  );
  return group ? group.label : null;
}
