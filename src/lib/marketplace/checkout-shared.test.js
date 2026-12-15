import { describe, expect, it } from "vitest";
import {
  checkContact,
  checkoutState,
  minutesLeft,
  normalisePhone,
  sellsOnline,
} from "./checkout-shared";
import { makeBrake } from "./brake";

const NOW = new Date("2026-12-15T10:00:00Z").getTime();
const hold = (over = {}) => ({
  status: "active",
  expiresAt: new Date(NOW + 10 * 60_000).toISOString(),
  ...over,
});

describe("which batches sell online", () => {
  it("only a partner's batch with its own prices and booking amount", () => {
    expect(
      sellsOnline({
        agentId: "a1",
        prices: { quad: 7499 },
        bookingAmount: 2000,
      }),
    ).toBe(true);
    expect(sellsOnline({ prices: { quad: 7499 }, bookingAmount: 2000 })).toBe(
      false,
    );
    expect(sellsOnline({ agentId: "a1", price: 7499 })).toBe(false);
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

describe("the brake on public booking routes", () => {
  it("stops a burst and lets it go after the window", () => {
    const brake = makeBrake({ windowMs: 1000, max: 2 });
    brake.note("ip", 0);
    brake.note("ip", 10);
    expect(brake.tooMany("ip", 20)).toBe(true);
    expect(brake.tooMany("ip", 1500)).toBe(false);
  });
});
