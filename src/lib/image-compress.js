import "server-only";

import sharp from "sharp";

/**
 * Every photo is shrunk before it is stored (Pankaj, Dec 18, 2026: "every
 * time we add a image its size should be reduced. I dont want any big
 * image."). Turned upright from the camera's EXIF, scaled so the long edge is
 * at most `maxEdge` (never enlarged), saved as WebP, with all metadata (GPS,
 * camera) dropped. Only this version is kept; next/image makes the smaller
 * sizes a page asks for, on the fly, and caches them.
 */
export const PHOTO_MAX_EDGE = 1600;
export const PHOTO_QUALITY = 78;
/** Papers (IDs, licences) keep more detail so the text stays readable. */
export const PAPER_MAX_EDGE = 2000;
export const PAPER_QUALITY = 85;

export async function compressImage(bytes, { maxEdge = PHOTO_MAX_EDGE, quality = PHOTO_QUALITY } = {}) {
  const input = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const { data, info } = await sharp(input, { failOn: "error", limitInputPixels: 80_000_000 })
    .rotate()
    .resize({ width: maxEdge, height: maxEdge, fit: "inside", withoutEnlargement: true })
    .webp({ quality, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  return { bytes: data, width: info.width, height: info.height, type: "image/webp", ext: "webp" };
}
