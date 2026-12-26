// get_notification_preferences() and set_notification_preferences()'s answer (B93; 05 M65; review-log X7-4):
// M65's five switches, all booleans. Built by 20261225352100_b93_notification_preferences.sql. A missing or
// mistyped switch is null.
import { z } from 'zod';

/** The member's per-type push switches; false means no push for that type (the inbox row stays). */
export interface NotificationPreferences {
  requests: boolean;
  tripChanges: boolean;
  reminders: boolean;
  messages: boolean;
  savedRides: boolean;
}

const answer = z.object({
  requests: z.boolean(),
  trip_changes: z.boolean(),
  reminders: z.boolean(),
  messages: z.boolean(),
  saved_rides: z.boolean(),
});

export function parseNotificationPreferences(data: unknown): NotificationPreferences | null {
  const parsed = answer.safeParse(data);
  if (!parsed.success) return null;
  const { requests, trip_changes, reminders, messages, saved_rides } = parsed.data;
  return {
    requests,
    tripChanges: trip_changes,
    reminders,
    messages,
    savedRides: saved_rides,
  };
}
