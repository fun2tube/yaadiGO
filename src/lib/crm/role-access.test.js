import { describe, expect, it } from "vitest";
import { canRecordPayouts, permissionsForRole, seesEveryLead, seesSaleMoney } from "@/lib/crm/schema";
import { canSeeLead, runsTripFor } from "@/lib/crm/scope";
import { TABS, canOpenTab } from "@/components/cms/admin-nav-items";

const as = (role) => ({ id: `u_${role}`, status: "active", permissions: permissionsForRole(role) });
const theirs = { id: "l1", ownerId: "u_other" };

describe("who may do what (owner's decisions, 2026-12-23)", () => {
  it("shows marketing every lead, without the money", () => {
    expect(canSeeLead(as("marketing"), theirs)).toBe(true);
    expect(seesSaleMoney(as("marketing"))).toBe(false);
  });

  it("keeps a colleague's lead closed to sales, bd and operations", () => {
    for (const role of ["sales", "bd", "ops"]) {
      expect(seesEveryLead(as(role))).toBe(false);
      expect(canSeeLead(as(role), theirs)).toBe(false);
    }
  });

  it("opens a lead to operations only for a trip handed to them", () => {
    expect(runsTripFor(as("ops"), [{ opsOwnerId: "u_ops" }])).toBe(true);
    expect(runsTripFor(as("ops"), [{ opsOwnerId: "u_ops2" }, { opsOwnerId: null }])).toBe(false);
    expect(runsTripFor(as("sales"), [{ opsOwnerId: "u_sales" }])).toBe(false);
  });

  it("lets accounts record payouts, and not sales, marketing or operations", () => {
    expect(["admin", "manager", "bd", "accounts"].every((r) => canRecordPayouts(as(r)))).toBe(true);
    expect(["sales", "marketing", "ops"].some((r) => canRecordPayouts(as(r)))).toBe(false);
  });

  it("gives accounts one way in to partner money, and nobody two", () => {
    const money = TABS.find((t) => t.href === "/admin/partners/money");
    expect(canOpenTab(as("accounts"), money)).toBe(true);
    expect(["admin", "manager", "sales"].some((r) => canOpenTab(as(r), money))).toBe(false);
  });
});
