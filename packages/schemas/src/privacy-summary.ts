// get_privacy_summary()'s answer (B43; 05 M58; 08 §20.7): how long trips and chats are kept. A malformed answer is
// null.
import { z } from 'zod';

export interface PrivacySummary {
  /** Trips and bookings lose the member's name after this long. */
  tripsMonths: number;
  /** A chat turns read-only this long after its trip. */
  chatsReadOnlyHours: number;
  /** A chat is deleted this long after its trip, unless a report or disagreement holds it. */
  chatsDeleteDays: number;
}

const count = z.number().int().positive();
const answerShape = z.object({
  trips_months: count,
  chats_read_only_hours: count,
  chats_delete_days: count,
});

export function parsePrivacySummary(answer: unknown): PrivacySummary | null {
  const parsed = answerShape.safeParse(answer);
  if (!parsed.success) return null;
  return {
    tripsMonths: parsed.data.trips_months,
    chatsReadOnlyHours: parsed.data.chats_read_only_hours,
    chatsDeleteDays: parsed.data.chats_delete_days,
  };
}
