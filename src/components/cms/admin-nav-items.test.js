import { describe, it, expect } from "vitest";

import { TABS, GROUPS, groupTabs, groupForPath } from "@/components/cms/admin-nav-items";

describe("admin menu groups", () => {
  it("puts every page in exactly one group", () => {
    const grouped = GROUPS.flatMap((group) => group.hrefs);
    expect([...grouped].sort()).toEqual(TABS.map((tab) => tab.href).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });

  it("keeps each page's permission as it was", () => {
    const gates = Object.fromEntries(
      TABS.map((tab) => [tab.href, [tab.permission, ...(tab.alsoPermission ?? [])].join("|")])
    );
    expect(gates).toEqual({
      "/admin": "",
      "/admin/leads": "leads.read",
      "/admin/customers": "leads.read",
      "/admin/bookings": "bookings.read",
      "/admin/quotations": "quotations.read",
      "/admin/operations": "bookings.read",
      "/admin/trips": "catalogue.read",
      "/admin/hotels": "catalogue.read|quotations.read",
      "/admin/departures": "bookings.read",
      "/admin/pages": "content.write",
      "/admin/blog": "content.read|content.write",
      "/admin/offers": "content.read|content.write",
      "/admin/reviews": "content.read|content.write",
      "/admin/partners": "partners.read",
      "/admin/partners/money": "invoices.write",
      "/admin/media": "quotations.read|catalogue.read|content.write",
      "/admin/invoices": "bookings.read",
      "/admin/payments": "bookings.read",
      "/admin/reports": "reports.read",
      "/admin/traffic": "reports.read",
      "/admin/staff": "team.read",
      "/admin/team": "team.read",
      "/admin/settings": "content.read|content.write",
    });
  });

  it("drops a group the person cannot open anything in", () => {
    const salesOnly = TABS.filter((tab) => ["/admin", "/admin/leads"].includes(tab.href));
    expect(groupTabs(salesOnly).map((group) => group.label)).toEqual([null, "Sales"]);
  });
});

describe("which section opens on its own", () => {
  it("opens the section holding the current page, including its detail pages", () => {
    expect(groupForPath("/admin/leads")).toBe("Sales");
    expect(groupForPath("/admin/leads/42")).toBe("Sales");
    expect(groupForPath("/admin/hotels")).toBe("Trips & operations");
    expect(groupForPath("/admin/team")).toBe("Settings");
  });

  it("opens none on Overview or outside the menu", () => {
    expect(groupForPath("/admin")).toBeNull();
    expect(groupForPath("/admin/login")).toBeNull();
    expect(groupForPath("/admin/leadsx")).toBeNull();
  });
});
