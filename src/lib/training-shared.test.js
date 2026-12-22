import { describe, it, expect } from "vitest";
import { TRAINING_VIDEOS, cleanTrainingLinks, shareText, trainingForPartner, trainingForStaff, trainingLink } from "@/lib/training-shared";

const ids = (videos) => videos.map((v) => v.id);

describe("training links", () => {
  it("turns any YouTube link into one short watch link", () => {
    expect(trainingLink("https://www.youtube.com/watch?v=abcDEF12345").url).toBe("https://youtu.be/abcDEF12345");
    expect(trainingLink("https://youtube.com/shorts/abcDEF12345?si=x").url).toBe("https://youtu.be/abcDEF12345");
    expect(trainingLink("https://youtu.be/abcDEF12345").embed).toContain("youtube-nocookie.com/embed/abcDEF12345");
  });

  it("refuses links that aren't YouTube", () => {
    expect(trainingLink("https://instagram.com/reel/abc")).toBeNull();
    expect(cleanTrainingLinks({ sales: "https://example.com/x" }).error).toMatch(/isn't a YouTube link/);
  });

  it("drops empty boxes and unknown ids", () => {
    expect(cleanTrainingLinks({ sales: " ", team: "https://youtu.be/abcDEF12345", other: "https://youtu.be/zzz999zzz" }).links).toEqual({
      team: "https://youtu.be/abcDEF12345",
    });
  });
});

describe("who sees which video", () => {
  it("has eight videos", () => {
    expect(TRAINING_VIDEOS).toHaveLength(8);
  });

  it("shows admin every video", () => {
    const { mine, share } = trainingForStaff("admin", {});
    expect(mine.length + share.length).toBe(8);
  });

  it("shows sales their own and the team basics, plus the ones to share", () => {
    const { mine, share } = trainingForStaff("sales", {});
    expect(ids(mine)).toEqual(["team", "sales"]);
    expect(ids(share)).toEqual(["traveller", "corporate", "partner"]);
  });

  it("gives every role at least its basics", () => {
    for (const role of ["ops", "marketing", "bd", "manager", "accounts", "unknown"]) {
      expect(ids(trainingForStaff(role, {}).mine)).toContain("team");
    }
  });

  it("shows partners their video and the booking one for customers", () => {
    const { mine, share } = trainingForPartner({ partner: "https://youtu.be/abcDEF12345" });
    expect(ids(mine)).toEqual(["partner"]);
    expect(mine[0].link.url).toBe("https://youtu.be/abcDEF12345");
    expect(ids(share)).toEqual(["traveller"]);
    expect(share[0].link).toBeNull();
  });

  it("puts the link in the WhatsApp text", () => {
    const [video] = trainingForPartner({ partner: "https://youtu.be/abcDEF12345" }).mine;
    expect(shareText(video)).toContain("https://youtu.be/abcDEF12345");
  });
});
