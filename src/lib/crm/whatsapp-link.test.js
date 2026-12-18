import { describe, expect, it } from "vitest";
import { quotationMessage, whatsappLink, whatsappNumber } from "./whatsapp-link";

describe("whatsapp links", () => {
  it("reads Indian numbers written any way", () => {
    for (const raw of ["9876543210", "09876543210", "+91 98765 43210", "91-9876543210", "0091 9876543210"]) {
      expect(whatsappNumber(raw)).toBe("919876543210");
    }
  });
  it("keeps foreign numbers and drops unreadable ones", () => {
    expect(whatsappNumber("+44 7700 900123")).toBe("447700900123");
    expect(whatsappNumber("12345")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });
  it("opens the customer's chat with the message typed in", () => {
    const url = whatsappLink("9876543210", "Hi & bye");
    expect(url).toBe("https://wa.me/919876543210?text=Hi%20%26%20bye");
    expect(whatsappLink("", "x")).toBe("https://wa.me/?text=x");
  });
  it("writes a short message with the link", () => {
    const text = quotationMessage({ name: "Riya Sharma", title: "Manali 5D", total: 42000, travellers: 2, link: "https://yaadigo.com/q/abc" });
    expect(text).toContain("Hi Riya,");
    expect(text).toContain("₹42,000 for 2 travellers");
    expect(text).toContain("https://yaadigo.com/q/abc");
  });
});
