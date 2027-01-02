// `has_photo` on a person a ride read names (B58; review-log X1-9): true only inside a ride context and while
// features.photos is on. Kept on the parsed value only when true, so a person with none reads as before.
import { z } from 'zod';

export const hasPhotoShape = { has_photo: z.boolean().optional() };

export const toHasPhoto = (p: { has_photo?: boolean | undefined }): { hasPhoto?: boolean } =>
  p.has_photo === true ? { hasPhoto: true } : {};
