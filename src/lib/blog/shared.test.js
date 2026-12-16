import { describe, expect, it } from "vitest";
import { bodyToText, cleanPost, faqsToText, slugify, textToBody, textToFaqs } from "./shared";

describe("blog text format", () => {
  it("turns marked plain text into blocks and back", () => {
    const text = "Intro line.\n\n## Best time\n\n- March\n- April\n\n> Roads close in July.";
    const body = textToBody(text);
    expect(body[0]).toBe("Intro line.");
    expect(body).toContainEqual({ h: "Best time" });
    expect(body).toContainEqual({ list: ["March", "April"] });
    expect(body).toContainEqual({ note: "Roads close in July." });
    expect(textToBody(bodyToText(body))).toEqual(body);
  });

  it("reads Q:/A: pairs", () => {
    const faqs = textToFaqs("Q: Is it safe?\nA: Yes, with a guide.\n\nQ: Cost?\nA: From the trip page.");
    expect(faqs).toHaveLength(2);
    expect(textToFaqs(faqsToText(faqs))).toEqual(faqs);
  });
});

describe("cleanPost", () => {
  it("needs a title and a body before publishing", () => {
    expect(cleanPost({ title: "Hi" }).error).toBeTruthy();
    expect(cleanPost({ title: "Spiti in June", status: "published" }).error).toMatch(/Write the post/);
  });

  it("builds a clean post with a slug from the title", () => {
    const { post } = cleanPost({ title: "Spiti in June!", bodyText: "Go.", status: "published", tags: "spiti, june", cover: "javascript:x" });
    expect(post.slug).toBe(slugify("Spiti in June!"));
    expect(post.tags).toEqual(["spiti", "june"]);
    expect(post.cover).toBeNull();
    expect(post.status).toBe("published");
  });

  it("refuses the editor's own address", () => {
    expect(cleanPost({ title: "New", slug: "new", bodyText: "x" }).error).toBeTruthy();
  });
});
