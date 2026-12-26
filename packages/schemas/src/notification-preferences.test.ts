import { describe, expect, it } from 'vitest';
import { parseNotificationPreferences } from './notification-preferences.ts';

const WIRE = {
  requests: true,
  trip_changes: false,
  reminders: true,
  messages: false,
  saved_rides: true,
};

describe('parseNotificationPreferences (B93; get_ and set_notification_preferences)', () => {
  it('reads the five switches', () => {
    expect(parseNotificationPreferences(WIRE)).toEqual({
      requests: true,
      tripChanges: false,
      reminders: true,
      messages: false,
      savedRides: true,
    });
  });

  it('refuses a missing switch or one that is not a boolean', () => {
    expect(parseNotificationPreferences({ ...WIRE, messages: undefined })).toBeNull();
    expect(parseNotificationPreferences({ ...WIRE, requests: 'true' })).toBeNull();
    expect(parseNotificationPreferences(null)).toBeNull();
  });
});
