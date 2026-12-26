// The member's home point (02 S0-124b): what get_my_home_point and set_my_home_point answer. The point is
// personal data: memory only, never logged. A malformed answer is null.
import { z } from 'zod';

export interface HomePoint {
  home: { lat: number; lng: number } | null;
}

const answer = z.object({
  home: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .nullable(),
});

export function parseHomePoint(data: unknown): HomePoint | null {
  const parsed = answer.safeParse(data);
  return parsed.success ? parsed.data : null;
}
