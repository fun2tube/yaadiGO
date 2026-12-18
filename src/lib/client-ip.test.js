import { describe, it, expect } from "vitest";
import { clientIp } from "./client-ip";

const req = (h) => ({ headers: new Headers(h) });

describe("clientIp", () => {
  it("trusts the proxy's X-Real-IP over a forged X-Forwarded-For", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.1.1.1, 9.9.9.9", "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
  });
  it("takes the last forwarded entry, which the proxy added", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.1.1.1, 9.9.9.9" }))).toBe("9.9.9.9");
  });
  it("is null with nothing to go on", () => {
    expect(clientIp(req({}))).toBeNull();
    expect(clientIp(new Headers())).toBeNull();
  });
});
