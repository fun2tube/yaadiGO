import { describe, it, expect, vi } from "vitest";
import sharp from "sharp";

vi.mock("server-only", () => ({}));

describe("compressImage", () => {
  it("shrinks a big photo to a 1600 px WebP with no metadata, and never enlarges a small one", async () => {
    const { compressImage } = await import("./image-compress");
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: { r: 30, g: 120, b: 60 } } })
      .withMetadata({ exif: { IFD0: { Copyright: "camera" } } })
      .jpeg({ quality: 95 })
      .toBuffer();
    const out = await compressImage(big);
    expect(out).toMatchObject({ width: 1600, height: 1200, type: "image/webp", ext: "webp" });
    const meta = await sharp(out.bytes).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();

    const small = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#fff" } }).png().toBuffer();
    expect(await compressImage(small)).toMatchObject({ width: 400, height: 300 });
  });

  it("refuses bytes that aren't a picture", async () => {
    const { compressImage } = await import("./image-compress");
    await expect(compressImage(Buffer.from("not an image at all"))).rejects.toThrow();
  });
});
