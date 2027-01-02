// Profile photos (B58; review-log X1-8, X1-9): what media-upload and get-media-url answer. Nothing else of either
// answer is read.
import { z } from 'zod';

/** get-media-url's answer: a 10-minute link. Never log it or the cache key. */
export interface AvatarLink {
  url: string;
  expiresAt: string;
  /** The stored object's own name: it changes with each new photo. */
  cacheKey: string;
}

const uploaded = z.object({ has_photo: z.literal(true) });

const link = z.object({
  // A web address, or a JPEG itself (a search row's driver): no file or content URI from the network.
  url: z.union([
    z.url({ protocol: /^https?$/ }),
    z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/),
  ]),
  expires_at: z.iso.datetime({ offset: true }),
  cache_key: z.string().min(1),
});

/** Never throws; null when the answer is malformed. */
export function parsePhotoUpload(answer: unknown): true | null {
  return uploaded.safeParse(answer).success ? true : null;
}

export function parseAvatarLink(answer: unknown): AvatarLink | null {
  const parsed = link.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return { url: d.url, expiresAt: d.expires_at, cacheKey: d.cache_key };
}
