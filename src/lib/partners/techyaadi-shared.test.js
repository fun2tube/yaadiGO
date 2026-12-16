import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import {
  bearerKey, hashKey, isPrivateAddress, newApiKey, seal, secretsKey, signBody, unseal, verifySignature, webhookPayload, webhookUrlProblem,
} from "./techyaadi-shared";

describe("API keys", () => {
  it("makes a key whose hash matches and reads it back from a header", () => {
    const k = newApiKey();
    expect(k.key.startsWith("yg_")).toBe(true);
    expect(hashKey(k.key)).toBe(k.keyHash);
    expect(bearerKey(`Bearer ${k.key}`)).toBe(k.key);
    expect(bearerKey("Bearer abc")).toBeNull();
    expect(bearerKey(undefined)).toBeNull();
  });
});

describe("webhook signatures", () => {
  const now = 1_800_000_000_000;
  it("verifies its own signature and refuses a changed body or an old one", () => {
    const sig = signBody("whsec_x", '{"a":1}', now);
    expect(verifySignature("whsec_x", '{"a":1}', sig, now)).toBe(true);
    expect(verifySignature("whsec_x", '{"a":2}', sig, now)).toBe(false);
    expect(verifySignature("whsec_y", '{"a":1}', sig, now)).toBe(false);
    expect(verifySignature("whsec_x", '{"a":1}', sig, now + 10 * 60_000)).toBe(false);
    expect(verifySignature("whsec_x", '{"a":1}', "nonsense", now)).toBe(false);
  });
});

describe("sealed secrets", () => {
  it("round-trips and needs a 32-byte key", () => {
    const key = secretsKey({ YAADIGO_SECRETS_KEY: crypto.randomBytes(32).toString("base64") });
    expect(unseal(seal("whsec_abc", key), key)).toBe("whsec_abc");
    expect(secretsKey({ YAADIGO_SECRETS_KEY: "short" })).toBeNull();
    expect(secretsKey({})).toBeNull();
  });
});

describe("webhook address", () => {
  it("takes a public https address and refuses the rest", () => {
    expect(webhookUrlProblem("https://crm.techyaadi.com/hooks/yaadigo")).toBeNull();
    expect(webhookUrlProblem("http://crm.techyaadi.com/x")).toMatch(/https/);
    expect(webhookUrlProblem("https://localhost/x")).toMatch(/public/);
    expect(webhookUrlProblem("https://10.0.0.5/x")).toMatch(/public/);
    expect(webhookUrlProblem("https://8.8.8.8/x")).toMatch(/host name/);
    expect(webhookUrlProblem("https://user:pw@a.com/x")).toMatch(/password/);
    expect(webhookUrlProblem("nope")).toMatch(/https/);
  });
  it("knows the private ranges", () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "172.20.0.1", "192.168.1.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
  });
});

describe("payload", () => {
  it("sends customer contact only on a booking", () => {
    const base = { id: "e1", at: "2026-12-16T00:00:00Z", payload: { customerPhone: "98", summary: "x" } };
    expect(webhookPayload({ ...base, type: "booking.confirmed" }).data.customer.phone).toBe("98");
    expect(webhookPayload({ ...base, type: "payout.recorded" }).data.customer).toBeUndefined();
  });
});
