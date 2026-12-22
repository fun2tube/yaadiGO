import { describe, it, expect } from "vitest";
import { customerEmailFor, teamEmailFor, renderEmailHtml, renderEmailText } from "./email-template";

const events = [
  { type: "lead.created", payload: { customerName: "riya sharma", summary: "Kasol · March · 4 travellers", customerMessage: "Thanks — we have your enquiry." } },
  { type: "quotation.sent", amount: 42000, payload: { customerName: "Riya", title: "Kasol Kheerganga", url: "https://yaadigo.com/q/abc123", customerMessage: "Your quotation for Kasol Kheerganga is ready: ₹42,000 for 4 travellers. View it here: https://yaadigo.com/q/abc123" } },
  { type: "quotation.reminder", amount: 42000, payload: { customerName: "Riya", title: "Kasol Kheerganga", url: "https://yaadigo.com/q/abc123", customerMessage: "Just checking you saw the quotation." } },
  { type: "booking.created", payload: { customerName: "Riya", reference: "YG-1042", summary: "Kedarkantha · 2 travellers", customerMessage: "Your booking YG-1042 is registered." } },
  { type: "booking.confirmed", payload: { customerName: "Riya", reference: "YG-1042", url: "https://yaadigo.com/trip/tok9", summary: "Kedarkantha · 9 Jan", customerMessage: "Your seats are booked. Your ticket: https://yaadigo.com/trip/tok9" } },
  { type: "payment.link.sent", amount: 1500, payload: { customerName: "Riya", title: "Kedarkantha", url: "https://rzp.io/i/xyz", customerMessage: "Here is your secure payment link. Pay by UPI, card or net banking: https://rzp.io/i/xyz" } },
  { type: "payment.failed", payload: { customerName: "Riya", reference: "YG-1042", customerMessage: "That payment did not go through." } },
  { type: "trip.upcoming", payload: { customerName: "Riya", reference: "YG-1042", customerMessage: "Kedarkantha starts on 9 Jan." } },
  { type: "trip.review_ask", payload: { reference: "YG-1042", customerMessage: "How was Kedarkantha?" } },
];

describe("branded customer emails", () => {
  for (const event of events) {
    it(`${event.type}: heading, absolute button, no bare links in the text`, () => {
      const d = customerEmailFor(event, "Update");
      expect(d.subject).toBeTruthy();
      expect(d.heading).toBeTruthy();
      expect(d.button.url).toMatch(/^https:\/\//);
      for (const para of d.paragraphs) expect(para).not.toMatch(/https?:\/\/|\/q\/|\/trip\//);
      const html = renderEmailHtml(d);
      expect(html).toContain("yaadigo-logo.png");
      expect(html).toContain(d.button.url);
      const text = renderEmailText(d);
      expect(text).toContain(d.button.url);
      expect(text).toContain("Team YaadiGo");
    });
  }

  it("uses the right button per moment", () => {
    const [, quote, , , confirmed, pay] = events.map((e) => customerEmailFor(e));
    expect(quote.button).toEqual({ label: "View your quotation", url: "https://yaadigo.com/q/abc123" });
    expect(confirmed.button.url).toBe("https://yaadigo.com/trip/tok9");
    expect(pay.button.url).toBe("https://rzp.io/i/xyz");
    expect(quote.rows).toContainEqual(["Total", "₹42,000"]);
  });

  it("payment receipt: amount, booking, balance", () => {
    const d = customerEmailFor({
      type: "payment.received",
      amount: 3000,
      payload: { customerName: "Riya", kind: "advance", method: "UPI", reference: "pay_123", bookingReference: "YG-1042", tripTitle: "Kedarkantha Trek", outstanding: 9000 },
    });
    expect(d.subject).toBe("Payment received for YG-1042, thank you");
    expect(d.rows).toEqual([
      ["Received", "₹3,000"],
      ["Booking", "YG-1042"],
      ["Trip", "Kedarkantha Trek"],
      ["Paid by", "UPI"],
      ["Payment ref", "pay_123"],
      ["Balance", "₹9,000"],
    ]);
    const full = customerEmailFor({ type: "payment.received", amount: 9000, payload: { kind: "balance", outstanding: 0, bookingReference: "YG-1042" } });
    expect(full.rows).toContainEqual(["Balance", "Paid in full"]);
    expect(full.paragraphs[0]).toContain("paid in full");
  });

  it("refund receipt reads as a refund", () => {
    const d = customerEmailFor({ type: "payment.received", amount: -2000, payload: { kind: "refund", bookingReference: "YG-1042" } });
    expect(d.heading).toBe("Your refund is on its way");
    expect(d.rows[0]).toEqual(["Refunded", "₹2,000"]);
    expect(d.rows.find(([l]) => l === "Balance")).toBeUndefined();
  });

  it("greets by first name, or says hi there", () => {
    expect(customerEmailFor(events[0]).greeting).toBe("Hi Riya,");
    expect(customerEmailFor(events[8]).greeting).toBe("Hi there,");
  });

  it("turns an old relative quote link into a full one", () => {
    const d = customerEmailFor({ type: "quotation.sent", payload: { title: "Spiti", customerMessage: "Ready. View it here: /q/old77" } });
    expect(d.button.url).toBe("https://yaadigo.com/q/old77");
  });

  it("escapes what customers typed", () => {
    const d = customerEmailFor({ type: "lead.created", payload: { customerName: "<b>x</b>", summary: "<script>alert(1)</script>" } });
    const html = renderEmailHtml(d);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("team alerts get the same look with an admin button", () => {
    const d = teamEmailFor({ title: "New enquiry — Riya", text: "Kasol\nRiya · 98xxxx", href: "/admin/leads/1" });
    expect(d.button.url).toBe("https://yaadigo.com/admin/leads/1");
    expect(renderEmailHtml(d)).toContain("YaadiGo team alert");
  });
});
