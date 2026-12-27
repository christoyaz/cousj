import { describe, expect, it } from 'vitest';
import { parseAdminStats } from './admin-stats.ts';

const answer = {
  from: '2026-12-01',
  to: '2026-12-07',
  campus_id: null,
  members: {
    total: 12,
    new: 1,
    active: 5,
    active_drivers: '<5',
    by_role: { student: 'hidden', teacher: '<5', psg: 0, unset: 0 },
  },
  trips: { published: 6, completed: 5, cancelled_by_driver: '<5', cancelled_late: 0 },
  seats: { offered: 20, booked: 8, fill_rate: 40 },
  requests: { created: 5, accepted: '<5', declined: 0, expired: 0, withdrawn: 0 },
  reliability: { late_cancel: '<5', no_show: 0, late_arrival: 0 },
  reports: { opened: '<5', closed: 0, median_first_action_h: 2.5 },
  sanctions: { warn: 0, suspend: 0, ban: 0 },
  impact: null,
  by_campus: [],
};

describe('parseAdminStats', () => {
  it('reads the numbers, the small ones and the hidden ones', () => {
    expect(parseAdminStats(answer)).toEqual(answer);
  });

  it('drops a key it does not name', () => {
    expect(parseAdminStats({ ...answer, user_ids: ['x'] })).toEqual(answer);
  });

  it.each([
    ['a missing block', { ...answer, trips: undefined }],
    ['another marker', { ...answer, sanctions: { warn: '<3', suspend: 0, ban: 0 } }],
    [
      'an impact total without its rides',
      { ...answer, impact: { since: '2026-09-01', through: null, totals: {} } },
    ],
    ['another word', { ...answer, sanctions: { ...answer.sanctions, ban: 'secret' } }],
    ['a negative count', { ...answer, members: { ...answer.members, total: -1 } }],
  ])('refuses %s', (_, bad) => {
    expect(parseAdminStats(bad)).toBeNull();
  });
});
