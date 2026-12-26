// admin_search_users and admin_get_user answers (B41; 06 §9.5). The console draws what is parsed here, so a malformed answer is null
// (a fault, never a half-drawn page); the member role, an e-mail and any key not named are dropped.
import { describe, expect, it } from 'vitest';
import { parseAdminUserDetail, parseAdminUserSearch } from './admin-users.ts';

const ID = '00000000-0000-4000-8000-0000000000a1';

const search = {
  rows: [
    {
      user_id: ID,
      display_name: 'Rita Nader',
      account_status: 'active',
      staff_roles: ['admin'],
      member_since: '2026-09',
    },
  ],
  more_results: false,
};

const detail = {
  user_id: ID,
  display_name: 'Maya Khoury',
  faculty: null,
  account_status: 'suspended',
  suspended_until: '2026-12-25T09:00:00+00:00',
  active_action_id: '00000000-0000-4000-8000-0000000000c3',
  member_since: '2026-09-14',
  last_sign_in: '2026-12-17',
  verified: true,
  verified_on: '2026-10-02',
  attestations: {
    age_18_plus: '2026-09-14',
    driving: null,
    charter: { version: 'v1', on: '2026-09-14' },
  },
  reports: { received: 2, filed: 0 },
  reliability: { window_months: 12, no_shows: 1, late_cancellations: 3, late_arrivals: 2 },
  blocks: { system_cancellations: 0 },
  staff_roles: [],
};

describe('parseAdminUserSearch', () => {
  it('keeps the rows with their staff roles and month, and the more_results flag', () => {
    expect(parseAdminUserSearch(search)).toEqual(search);
  });

  it('drops a key it does not name, such as a role or an e-mail', () => {
    const rows = search.rows.map((row) => ({ ...row, badge: 'student', email: 'x@a.test' }));
    expect(parseAdminUserSearch({ ...search, rows })).toEqual(search);
  });

  it.each([
    ['a missing flag', { rows: [] }],
    ['a row without an id', { rows: [{ display_name: 'A' }], more_results: false }],
    [
      'a staff role that is not text',
      { ...search, rows: [{ ...search.rows[0], staff_roles: [1] }] },
    ],
    ['null', null],
  ])('is null on %s', (_name, answer) => {
    expect(parseAdminUserSearch(answer)).toBeNull();
  });
});

describe('parseAdminUserDetail', () => {
  it('reads the cars with their masked plate, never a whole one; none is null, a malformed car is refused (B59)', () => {
    const car = {
      make: 'Testmake',
      model: 'First',
      year: 2018,
      colour: 'white',
      plate_hint: '•• 01',
      default: true,
    };
    expect(parseAdminUserDetail({ ...detail, vehicles: [car] })?.vehicles).toEqual([car]);
    expect(parseAdminUserDetail({ ...detail, vehicles: [] })?.vehicles).toEqual([]);
    expect(parseAdminUserDetail(detail)?.vehicles).toBeNull();
    expect(parseAdminUserDetail({ ...detail, vehicles: null })?.vehicles).toBeNull();
    expect(parseAdminUserDetail({ ...detail, vehicles: [{ ...car, colour: 'pink' }] })).toBeNull();
    expect(parseAdminUserDetail({ ...detail, vehicles: [{ ...car, plate_hint: 7 }] })).toBeNull();
    const whole = parseAdminUserDetail({ ...detail, vehicles: [{ ...car, plate: 'X100001' }] });
    expect(whole?.vehicles).toEqual([car]);
  });

  it('reads the ratings; none is null, a value out of range is refused (B76)', () => {
    const ratings = { average: 4.5, count: 3, tags: { punctual: 2 } };
    expect(parseAdminUserDetail({ ...detail, ratings })?.ratings).toEqual(ratings);
    expect(parseAdminUserDetail(detail)?.ratings).toBeNull();
    expect(parseAdminUserDetail({ ...detail, ratings: null })?.ratings).toBeNull();
    expect(parseAdminUserDetail({ ...detail, ratings: { ...ratings, average: 6 } })).toBeNull();
    expect(parseAdminUserDetail({ ...detail, ratings: { ...ratings, count: -1 } })).toBeNull();
  });

  it('keeps every block a moderator reads, with no e-mail', () => {
    const parsed = parseAdminUserDetail(detail);
    expect(parsed).toMatchObject({
      display_name: 'Maya Khoury',
      faculty: null,
      verified: true,
      verified_on: '2026-10-02',
      reports: { received: 2, filed: 0 },
      reliability: { window_months: 12, no_shows: 1, late_cancellations: 3, late_arrivals: 2 },
    });
    expect(parsed?.email).toBeUndefined();
  });

  it('keeps the standing action id for the Decide panel, reads a missing key as none, and refuses text', () => {
    expect(parseAdminUserDetail(detail)?.active_action_id).toBe(
      '00000000-0000-4000-8000-0000000000c3',
    );
    const older: Record<string, unknown> = { ...detail };
    delete older['active_action_id'];
    expect(parseAdminUserDetail(older)?.active_action_id).toBeNull();
    expect(parseAdminUserDetail({ ...detail, active_action_id: 'abc' })).toBeNull();
  });

  it('reads the late-arrivals count, and takes a missing one as none (an older answer)', () => {
    expect(parseAdminUserDetail(detail)?.reliability.late_arrivals).toBe(2);
    const older = {
      ...detail,
      reliability: { window_months: 12, no_shows: 1, late_cancellations: 3 },
    };
    expect(parseAdminUserDetail(older)?.reliability.late_arrivals).toBe(0);
    expect(
      parseAdminUserDetail({
        ...detail,
        reliability: { ...detail.reliability, late_arrivals: -1 },
      }),
    ).toBeNull();
  });

  it('keeps the admin read’s e-mail, and drops a key it does not name', () => {
    const parsed = parseAdminUserDetail({
      ...detail,
      email: 'maya@usj.test',
      badge: 'student',
      lat: 33.8,
    });
    expect(parsed?.email).toBe('maya@usj.test');
    expect(parsed).not.toHaveProperty('badge');
    expect(parsed).not.toHaveProperty('lat');
  });

  it('reads a member with nothing to show (no sign-in, no verified date, no attestation)', () => {
    const quiet = {
      ...detail,
      suspended_until: null,
      active_action_id: null,
      last_sign_in: null,
      verified: false,
      verified_on: null,
      attestations: { age_18_plus: null, driving: null, charter: null },
    };
    expect(parseAdminUserDetail(quiet)?.verified_on).toBeNull();
  });

  describe('the report links and sanction rows (admin_get_user, 20261221150000)', () => {
    const R1 = '00000000-0000-4000-8000-0000000000b1';
    const S1 = '00000000-0000-4000-8000-0000000000c1';
    const S2 = '00000000-0000-4000-8000-0000000000c2';
    const withHistory = {
      ...detail,
      reports: {
        received: 1,
        filed: 0,
        received_recent: [
          {
            id: R1,
            category: 'harassment',
            status: 'open',
            created_at: '2026-12-17T08:00:00+00:00',
          },
        ],
        filed_recent: [],
      },
      sanctions: [
        {
          id: S2,
          action: 'lift',
          suspend_days: null,
          starts_at: '2026-12-18T08:00:00+00:00',
          ends_at: null,
          created_at: '2026-12-18T08:00:00+00:00',
          lifts_action_id: S1,
          lifted: false,
          actor: { user_id: ID, display_name: 'Rita Nader' },
          reason: 'Appeal accepted',
        },
        {
          id: S1,
          action: 'suspend',
          suspend_days: 7,
          starts_at: '2026-12-17T08:00:00+00:00',
          ends_at: '2026-12-24T08:00:00+00:00',
          created_at: '2026-12-17T08:00:00+00:00',
          lifts_action_id: null,
          lifted: true,
          actor: null,
          reason: null,
        },
      ],
    };

    it('keeps the report links and the sanction rows, in the server order', () => {
      const parsed = parseAdminUserDetail(withHistory);
      expect(parsed?.reports.received_recent).toEqual(withHistory.reports.received_recent);
      expect(parsed?.sanctions.map((s) => s.id)).toEqual([S2, S1]);
      expect(parsed?.sanctions[0]?.actor).toEqual({ user_id: ID, display_name: 'Rita Nader' });
      expect(parsed?.sanctions[1]).toMatchObject({ actor: null, reason: null, lifted: true });
    });

    it('reads an answer without the new keys as no links and no rows', () => {
      const parsed = parseAdminUserDetail(detail);
      expect(parsed?.reports.received_recent).toEqual([]);
      expect(parsed?.reports.filed_recent).toEqual([]);
      expect(parsed?.sanctions).toEqual([]);
    });

    it('drops a key a link or a row is not meant to carry (a note, a message, a report id list)', () => {
      const parsed = parseAdminUserDetail({
        ...withHistory,
        reports: {
          ...withHistory.reports,
          received_recent: [{ ...withHistory.reports.received_recent[0], note: 'private' }],
        },
        sanctions: [{ ...withHistory.sanctions[1], user_message: 'x', report_ids: [R1] }],
      });
      expect(parsed?.reports.received_recent[0]).not.toHaveProperty('note');
      expect(parsed?.sanctions[0]).not.toHaveProperty('user_message');
      expect(parsed?.sanctions[0]).not.toHaveProperty('report_ids');
    });

    it.each([
      [
        'a report link without an id',
        {
          received_recent: [
            { category: 'spam', status: 'open', created_at: '2026-12-17T08:00:00+00:00' },
          ],
        },
      ],
      [
        'a report date without an offset',
        {
          filed_recent: [
            { id: R1, category: 'spam', status: 'open', created_at: '2026-12-17T08:00:00' },
          ],
        },
      ],
    ])('is null on %s', (_name, patch) => {
      expect(
        parseAdminUserDetail({ ...withHistory, reports: { received: 1, filed: 0, ...patch } }),
      ).toBeNull();
    });

    it.each([
      ['a row without an id', { ...withHistory.sanctions[1], id: undefined }],
      ['a lifted flag that is text', { ...withHistory.sanctions[1], lifted: 'no' }],
      ['an actor without a name', { ...withHistory.sanctions[0], actor: { user_id: ID } }],
      [
        'a start without an offset',
        { ...withHistory.sanctions[1], starts_at: '2026-12-17T08:00:00' },
      ],
    ])('is null on %s', (_name, row) => {
      expect(parseAdminUserDetail({ ...withHistory, sanctions: [row] })).toBeNull();
    });
  });

  it.each([
    ['a missing reports block', { ...detail, reports: undefined }],
    ['a negative count', { ...detail, blocks: { system_cancellations: -1 } }],
    ['a verified flag that is text', { ...detail, verified: 'yes' }],
    ['a suspension end without an offset', { ...detail, suspended_until: '2026-12-25T09:00:00' }],
    ['an id that is not a uuid', { ...detail, user_id: 'abc' }],
  ])('is null on %s', (_name, answer) => {
    expect(parseAdminUserDetail(answer)).toBeNull();
  });
});

describe('parseAdminUserDetail: the reason category (S0-82)', () => {
  const row = {
    id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
    action: 'suspend',
    suspend_days: 7,
    starts_at: '2026-12-17T08:00:00+00:00',
    ends_at: '2026-12-24T08:00:00+00:00',
    created_at: '2026-12-17T08:00:00+00:00',
    lifts_action_id: null,
    lifted: false,
    actor: null,
    reason: null,
  };

  it('keeps the category, and reads a row without one as none', () => {
    const parsed = parseAdminUserDetail({
      ...detail,
      sanctions: [{ ...row, reason_code: 'harassment' }, row],
    });
    expect(parsed?.sanctions.map((s) => s.reason_code)).toEqual(['harassment', null]);
  });
});
