import { describe, expect, it } from "vitest";
import {
  checkContact,
  checkoutState,
  minutesLeft,
  normalisePhone,
  policyFor,
  sellsOnline,
  UNPAID,
} from "./checkout-shared";

const NOW = new Date("2026-12-15T10:00:00Z").getTime();
const hold = (over = {}) => ({
  status: "active",
  expiresAt: new Date(NOW + 10 * 60_000).toISOString(),
  ...over,
});

describe("which batches sell online", () => {
  it("a partner's batch needs its own prices and booking amount", () => {
    expect(
      sellsOnline({
        agentId: "a1",
        prices: { quad: 7499 },
        bookingAmount: 2000,
      }),
    ).toBe(true);
    expect(sellsOnline({ agentId: "a1", price: 7499 })).toBe(false);
  });

  it("YaadiGo's own batch sells once it has a price", () => {
    expect(sellsOnline({ price: 7499 })).toBe(true);
    expect(sellsOnline({ price: 0 })).toBe(false);
    expect(sellsOnline(null)).toBe(false);
  });

  it("uses the partner's policy, or YaadiGo's own", () => {
    expect(policyFor({ agentId: "a1", policy: "firm" })).toBe("firm");
    expect(policyFor({ price: 7499 })).toBe("standard");
  });
});

describe("a checkout closed because nobody paid", () => {
  it("reads as a closed window, not a cancelled booking", () => {
    const released = hold({ status: "released", releasedByName: UNPAID });
    expect(checkoutState({ hold: released, booking: { status: "cancelled", collected: 0 }, now: NOW })).toBe("expired");
    expect(checkoutState({ hold: released, booking: { status: "cancelled", collected: 2000 }, now: NOW })).toBe("cancelled");
    expect(checkoutState({ hold: hold(), booking: { status: "cancelled", collected: 0 }, now: NOW })).toBe("cancelled");
  });
});

describe("contact details", () => {
  it("accepts the ways people type an Indian mobile", () => {
    expect(normalisePhone("98765 43210")).toBe("9876543210");
    expect(normalisePhone("+91-98765-43210")).toBe("9876543210");
    expect(normalisePhone("098765 43210")).toBe("9876543210");
    expect(normalisePhone("12345 67890")).toBe(null);
    expect(normalisePhone("98765")).toBe(null);
  });

  it("says what to fix, field by field", () => {
    expect(
      checkContact({ name: "R", phone: "123", email: "x@" }).problems,
    ).toEqual({
      name: expect.any(String),
      phone: expect.any(String),
      email: expect.any(String),
    });
    expect(
      checkContact({ name: "  Riya   Sharma ", phone: "9876543210", email: "" })
        .contact,
    ).toEqual({
      name: "Riya Sharma",
      phone: "9876543210",
      email: null,
    });
  });
});

describe("where a checkout stands", () => {
  it("paying while the window is open, expired after it with nothing paid", () => {
    expect(
      checkoutState({
        hold: hold(),
        booking: { status: "requested" },
        now: NOW,
      }),
    ).toBe("paying");
    expect(
      checkoutState({
        hold: hold(),
        booking: { status: "requested" },
        now: NOW + 11 * 60_000,
      }),
    ).toBe("expired");
    expect(minutesLeft(hold(), NOW)).toBe(10);
  });

  it("confirmed once paid and converted; review when money came in without seats", () => {
    expect(
      checkoutState({
        hold: hold({ status: "converted" }),
        booking: { status: "part-paid", collected: 2000 },
        now: NOW,
      }),
    ).toBe("confirmed");
    expect(
      checkoutState({
        hold: hold({ status: "active" }),
        booking: { status: "requested", collected: 2000 },
        now: NOW + 20 * 60_000,
      }),
    ).toBe("review");
    expect(
      checkoutState({
        hold: hold({ status: "converted" }),
        booking: { status: "cancelled" },
        now: NOW,
      }),
    ).toBe("cancelled");
  });
});
