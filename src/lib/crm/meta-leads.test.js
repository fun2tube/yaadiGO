import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { enquiryFromMetaLead, leadgenIds, metaSignatureOk } from "./meta-leads";

describe("Meta lead ads", () => {
  it("accepts only a body signed with the app secret", () => {
    const body = JSON.stringify({ entry: [] });
    const sig = "sha256=" + crypto.createHmac("sha256", "s3cret").update(body).digest("hex");
    expect(metaSignatureOk(body, sig, "s3cret")).toBe(true);
    expect(metaSignatureOk(body, sig, "other")).toBe(false);
    expect(metaSignatureOk(body, null, "s3cret")).toBe(false);
  });

  it("finds the lead ids in a webhook call", () => {
    const payload = { entry: [{ changes: [{ field: "leadgen", value: { leadgen_id: "123", form_id: "9" } }, { field: "feed", value: {} }] }] };
    expect(leadgenIds(payload)).toEqual([{ leadgenId: "123", formId: "9", adId: null }]);
  });

  it("turns form answers into an enquiry tagged meta-ads", () => {
    const e = enquiryFromMetaLead({
      field_data: [
        { name: "full_name", values: ["Asha Rao"] },
        { name: "phone_number", values: ["+919876543210"] },
        { name: "email", values: ["asha@example.com"] },
        { name: "Which destination?", values: ["Spiti"] },
        { name: "Travel month", values: ["June"] },
        { name: "How many people?", values: ["6"] },
        { name: "Budget per person", values: ["20k"] },
      ],
    });
    expect(e).toMatchObject({ name: "Asha Rao", phone: "+919876543210", destination: "Spiti", dates: "June", groupSize: 6, source: "meta-ads" });
    expect(e.message).toContain("Budget: 20k");
  });
});
