// admin_list_search_flags(p_day) answer (B50; 08 V-10, 06 §10): the members above the day's search threshold, with
// counts only. A malformed answer is null. display_name is null when the account is gone; zod drops unnamed keys.
import { z } from 'zod';

const count = z.number().int().nonnegative();

const searchFlags = z.object({
  day: z.iso.date(),
  threshold: count,
  total: count,
  rows: z.array(
    z.object({ user_id: z.uuid(), display_name: z.string().nullable(), searches: count }),
  ),
});

export type SearchFlags = z.infer<typeof searchFlags>;

export function parseSearchFlags(answer: unknown): SearchFlags | null {
  const parsed = searchFlags.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
