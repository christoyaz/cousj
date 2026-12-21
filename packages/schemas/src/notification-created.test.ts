// The user: topic's notification.created (B25; 02 §7.2, 05 §8): the database sends the id of the new inbox row and
// nothing else; the app reads the inbox again. A malformed or padded payload is null, so the hint never carries
// text, a name or a position into the app. Realtime adds the message's own `id` to what it delivers: allowed, dropped.
import { describe, expect, it } from 'vitest';
import { parseNotificationCreated } from './notification-created.ts';

const NOTIFICATION = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const MESSAGE = '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a';

describe('parseNotificationCreated', () => {
  it('keeps the id of the new notification', () => {
    expect(parseNotificationCreated({ notification_id: NOTIFICATION })).toEqual({
      notificationId: NOTIFICATION,
    });
  });

  it("accepts the payload as Realtime delivers it (it adds the message's own id) and keeps no message id", () => {
    expect(parseNotificationCreated({ id: MESSAGE, notification_id: NOTIFICATION })).toEqual({
      notificationId: NOTIFICATION,
    });
    expect(parseNotificationCreated({ id: 'nope', notification_id: NOTIFICATION })).toBeNull();
    expect(
      parseNotificationCreated({ id: MESSAGE, notification_id: NOTIFICATION, body: 'hi' }),
    ).toBeNull();
  });

  it('is null for anything but exactly {notification_id}', () => {
    for (const payload of [
      null,
      undefined,
      'created',
      [],
      {},
      { notification_id: 'nope' },
      { notification_id: 7 },
      { notification_id: NOTIFICATION, type: 'request_accepted' },
      { notification_id: NOTIFICATION, ctx: {} },
      { session_id: NOTIFICATION },
    ]) {
      expect(parseNotificationCreated(payload)).toBeNull();
    }
  });
});
