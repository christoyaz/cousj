// get_privacy_summary()'s answer (B43; 05 M58): the retention times, or null for a malformed one.
import { describe, expect, it } from 'vitest';
import { parsePrivacySummary } from './privacy-summary.ts';

const answer = { trips_months: 12, chats_read_only_hours: 168, chats_delete_days: 30 };

describe('parsePrivacySummary', () => {
  it('reads the three times', () => {
    expect(parsePrivacySummary(answer)).toEqual({
      tripsMonths: 12,
      chatsReadOnlyHours: 168,
      chatsDeleteDays: 30,
    });
  });

  it('refuses a missing, fractional or zero time', () => {
    expect(parsePrivacySummary({ ...answer, chats_delete_days: undefined })).toBeNull();
    expect(parsePrivacySummary({ ...answer, trips_months: 1.5 })).toBeNull();
    expect(parsePrivacySummary({ ...answer, chats_read_only_hours: 0 })).toBeNull();
    expect(parsePrivacySummary([])).toBeNull();
  });
});
