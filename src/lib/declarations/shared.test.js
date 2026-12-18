import { describe, expect, it } from "vitest";
import { CONDITIONS, CONFIRMATIONS, validateDeclaration } from "./shared";

const form = (over = {}) => {
  const data = {
    name: "Asha Verma",
    age: "29",
    phone: "+91 98100 00000",
    emergencyName: "Ravi Verma",
    emergencyPhone: "98100 11111",
    departureDate: "2026-12-25",
    signature: "asha verma",
    ...Object.fromEntries(CONDITIONS.map((c) => [`c_${c.id}`, "no"])),
    ...Object.fromEntries(CONFIRMATIONS.map((c) => [`k_${c.id}`, "on"])),
    ...over,
  };
  return { get: (k) => data[k] ?? null };
};

describe("medical declaration", () => {
  it("accepts a complete form, signed with the traveller's own name", () => {
    const { value, errors } = validateDeclaration(form());
    expect(errors).toBeUndefined();
    expect(value).toMatchObject({ name: "Asha Verma", age: 29, guardianName: null, conditions: { heart: false } });
  });

  it("needs every condition answered and every confirmation ticked", () => {
    const { errors } = validateDeclaration(form({ c_heart: null, k_truthful: null }));
    expect(Object.keys(errors)).toEqual(expect.arrayContaining(["c_heart", "k_truthful"]));
  });

  it("asks for details when any answer is yes", () => {
    expect(validateDeclaration(form({ c_breathing: "yes" })).errors).toHaveProperty("details");
    expect(validateDeclaration(form({ c_breathing: "yes", details: "Mild asthma, carry an inhaler" })).value.conditions.breathing).toBe(true);
  });

  it("has a guardian sign for under-18s and refuses a mismatched signature", () => {
    expect(validateDeclaration(form({ age: "15" })).errors).toHaveProperty("guardianName");
    expect(validateDeclaration(form({ age: "15", guardianName: "Ravi Verma" })).errors).toHaveProperty("signature");
    expect(validateDeclaration(form({ age: "15", guardianName: "Ravi Verma", signature: "Ravi Verma" })).value.guardianName).toBe("Ravi Verma");
    expect(validateDeclaration(form({ signature: "Someone Else" })).errors).toHaveProperty("signature");
  });

  it("enforces the trek's minimum age", () => {
    expect(validateDeclaration(form({ age: "8" }), { minAge: 10 }).errors.age).toMatch(/minimum age/);
  });
});
