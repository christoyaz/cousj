// The sanction calls' answers (B40; 06 §9.3, §10): the member search, the member header, the preview, the applied
// sanction and the lift. A malformed answer is null (a fault, never a half-drawn page) and a key the page does not
// name is dropped, so an e-mail an admin's member read carries never reaches the page.
import { describe, expect, it } from 'vitest';
import {
  parseSanctionApplied,
  parseSanctionLifted,
  parseSanctionMember,
  parseSanctionPreview,
  parseSanctionSearch,
} from './admin-sanctions.ts';

const ID = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const AT = '2026-12-25T10:00:00+00:00';

describe('parseSanctionSearch', () => {
  const row = {
    user_id: ID,
    display_name: 'Maya Khoury',
    account_status: 'active',
    staff_roles: ['moderator'],
    member_since: '2026-10',
  };

  it('keeps each hit by id, name and account status and drops the rest', () => {
    expect(parseSanctionSearch({ rows: [row], more_results: true })).toEqual({
      rows: [{ user_id: ID, display_name: 'Maya Khoury', account_status: 'active' }],
      more_results: true,
    });
  });

  it.each([null, {}, { rows: [{ ...row, user_id: 'x' }], more_results: false }])(
    'refuses %j',
    (bad) => {
      expect(parseSanctionSearch(bad)).toBeNull();
    },
  );
});

describe('parseSanctionMember', () => {
  it('keeps the name, the account state and the end of a suspension, never an e-mail', () => {
    const answer = {
      user_id: ID,
      display_name: 'Maya Khoury',
      account_status: 'suspended',
      suspended_until: AT,
      active_action_id: ACTION,
      staff_roles: ['moderator'],
      email: 'maya@demo.usj.test',
    };
    expect(parseSanctionMember(answer)).toEqual({
      user_id: ID,
      display_name: 'Maya Khoury',
      account_status: 'suspended',
      suspended_until: AT,
      active_action_id: ACTION,
      staff_roles: ['moderator'],
    });
  });

  it('keeps the staff roles, and refuses an answer without them or with a malformed list', () => {
    const base = {
      user_id: ID,
      display_name: 'Maya Khoury',
      account_status: 'active',
      suspended_until: null,
    };
    expect(parseSanctionMember({ ...base, staff_roles: [] })?.staff_roles).toEqual([]);
    expect(
      parseSanctionMember({ ...base, staff_roles: ['admin', 'moderator'] })?.staff_roles,
    ).toEqual(['admin', 'moderator']);
    expect(parseSanctionMember(base)).toBeNull();
    expect(parseSanctionMember({ ...base, staff_roles: 'admin' })).toBeNull();
    expect(parseSanctionMember({ ...base, staff_roles: [1] })).toBeNull();
  });

  it('reads the standing sanction as null when there is none or the key is absent', () => {
    const base = {
      user_id: ID,
      display_name: 'Maya Khoury',
      account_status: 'active',
      suspended_until: null,
      staff_roles: [],
    };
    expect(parseSanctionMember({ ...base, active_action_id: null })?.active_action_id).toBeNull();
    expect(parseSanctionMember(base)?.active_action_id).toBeNull();
    expect(parseSanctionMember({ ...base, active_action_id: 'x' })).toBeNull();
  });

  it('accepts an active member with no end and refuses a missing name', () => {
    expect(
      parseSanctionMember({
        user_id: ID,
        display_name: 'Maya Khoury',
        account_status: 'active',
        suspended_until: null,
        staff_roles: [],
      })?.suspended_until,
    ).toBeNull();
    expect(parseSanctionMember({ user_id: ID, account_status: 'active' })).toBeNull();
  });
});

describe('parseSanctionPreview', () => {
  const preview = {
    trips_cancelled: 2,
    bookings_cancelled: 3,
    passengers_affected: 2,
    series_affected: 1,
    held_amount_returned_minor: 0,
    suggested: 'suspend_7d',
  };

  it('parses the counts and the ladder step', () => {
    expect(parseSanctionPreview(preview)).toEqual(preview);
  });

  it.each([null, { ...preview, trips_cancelled: -1 }, { ...preview, suggested: 7 }])(
    'refuses %j',
    (bad) => {
      expect(parseSanctionPreview(bad)).toBeNull();
    },
  );
});

describe('parseSanctionApplied', () => {
  const applied = {
    action_id: ACTION,
    action: 'suspend_7d',
    ends_at: AT,
    status: 'suspended',
    trips_cancelled: 2,
    bookings_cancelled: 3,
    reports_actioned: 1,
  };

  it('parses a suspension and a warning (no end)', () => {
    expect(parseSanctionApplied(applied)).toEqual(applied);
    expect(
      parseSanctionApplied({ ...applied, action: 'warn', ends_at: null, status: 'active' })
        ?.ends_at,
    ).toBeNull();
  });

  it('refuses an answer with no action id', () => {
    expect(parseSanctionApplied({ ...applied, action_id: 'x' })).toBeNull();
  });
});

describe('parseSanctionLifted', () => {
  it('parses a lift, with the end of a suspension that still stands or none', () => {
    const lifted = {
      action_id: ACTION,
      lifts_action_id: ID,
      status: 'active',
      suspended_until: null,
    };
    expect(parseSanctionLifted(lifted)).toEqual(lifted);
    expect(
      parseSanctionLifted({ ...lifted, status: 'suspended', suspended_until: AT })?.status,
    ).toBe('suspended');
    expect(parseSanctionLifted({ ...lifted, lifts_action_id: undefined })).toBeNull();
  });
});
