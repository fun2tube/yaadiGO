import { describe, it, expect } from "vitest";
import {
  base32Encode, base32Decode, totpForStep, verifyTotp, stepAt, newTotpSecret,
  newRecoveryCodes, hashRecovery, otpauthUri, mfaRequired,
} from "./totp-shared";

// RFC 6238 appendix B, SHA-1 seed, last six digits.
const SEED = Buffer.from("12345678901234567890");

describe("totp", () => {
  it("matches the RFC 6238 test vectors", () => {
    expect(totpForStep(SEED, stepAt(59 * 1000))).toBe("287082");
    expect(totpForStep(SEED, stepAt(1111111109 * 1000))).toBe("081804");
    expect(totpForStep(SEED, stepAt(2000000000 * 1000))).toBe("279037");
  });

  it("round-trips base32", () => {
    const secret = newTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret))).toBe(secret);
  });

  it("accepts one step of drift and refuses a replay", () => {
    const secret = base32Encode(SEED);
    const now = 1111111109 * 1000;
    const step = stepAt(now);
    expect(verifyTotp(secret, totpForStep(SEED, step - 1), { now })).toBe(step - 1);
    expect(verifyTotp(secret, "081 804", { now })).toBe(step);
    expect(verifyTotp(secret, "081804", { now, lastStep: step })).toBeNull();
    expect(verifyTotp(secret, totpForStep(SEED, step - 2), { now })).toBeNull();
    expect(verifyTotp(secret, "12ab56", { now })).toBeNull();
  });

  it("makes recovery codes that hash the same however they are typed", () => {
    const codes = newRecoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(hashRecovery(codes[0].toUpperCase().replace("-", " "))).toBe(hashRecovery(codes[0]));
  });

  it("builds an authenticator link and reads the setting", () => {
    expect(otpauthUri({ secret: "ABCD", account: "a@b.c" })).toContain("otpauth://totp/YaadiGo%20Admin%3Aa%40b.c?secret=ABCD");
    expect(mfaRequired({ YAADIGO_ADMIN_MFA: "required" })).toBe(true);
    expect(mfaRequired({})).toBe(false);
  });
});
