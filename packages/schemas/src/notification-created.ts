// The user: topic's notification.created (B25; 02 §7.2, 05 §8): `{notification_id}`, the id of the new inbox row
// and nothing else (private.broadcast enforces the same list). The event is a hint, never the row: the app reads
// the inbox and its count again. Realtime adds the message's own `id` (a uuid) to every payload it delivers (seen
// on the local stack, tools/realtime/user-topic.int.test.ts): that one field is allowed and dropped, or no event
// would ever reach the app. A parser answers null for anything else and keeps nothing of what it refused.
import { z } from 'zod';

/** notification.created: the inbox row that was just made. */
export interface NotificationCreated {
  notificationId: string;
}

const created = z.strictObject({
  id: z.uuid().optional(),
  notification_id: z.uuid(),
});

export function parseNotificationCreated(payload: unknown): NotificationCreated | null {
  const parsed = created.safeParse(payload);
  return parsed.success ? { notificationId: parsed.data.notification_id } : null;
}
