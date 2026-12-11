/**
 * Optional in-memory copies of images (data: URLs), keyed by their normal path.
 * The live site registers none. The sandboxed preview registers them, because a frame with an opaque
 * origin may not read the pixels of images it fetched (canvas and WebGL need clean pixels).
 */
const EMBEDDED = new Map();

export function registerEmbeddedImages(map) { for (const [k, v] of Object.entries(map)) EMBEDDED.set(k, v); }

export const hasEmbedded = src => EMBEDDED.has(src);
export const embeddedUrl = src => EMBEDDED.get(src);

/** Decode a registered image from its bytes (no network request, no img-src needed). */
export async function embeddedBitmap(src) {
  const dataUrl = EMBEDDED.get(src);
  const [head, b64] = dataUrl.split(",");
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return createImageBitmap(new Blob([bytes], { type: head.slice(5, head.indexOf(";")) }));
}
