// get_my_account_state()'s answer (B24; 02 §7.1; 05 §6.1, §7.6, M09): the caller's own account state, which the
// boot runner routes on. The answer is parsed before use: a malformed one is null, and the parsed value keeps
// only what the app reads (no staff role: the app never shows one).
import { describe, expect, it } from 'vitest';
import { parseAccountState } from './account-state.ts';

// The shape the migration builds (20261128100000_b24b_account_state.sql), with PostgreSQL's jsonb timestamps.
const answer = {
  status: 'active',
  suspended_until: null,
  status_changed_at: '2026-11-28T09:00:00.123456+00:00',
  onboarded: true,
  onboarded_at: '2026-11-28T09:05:00+00:00',
  age_confirmed: true,
  documents_awaiting: [],
  driver_attested: false,
  roles: [],
  locale: 'en',
  accept_invites: true,
  deletion_requested_at: null,
};

describe('parseAccountState', () => {
  it("reads an active, onboarded member's state", () => {
    expect(parseAccountState(answer)).toEqual({
      status: 'active',
      suspendedUntil: null,
      reasonCode: null,
      statusChangedAt: '2026-11-28T09:00:00.123456+00:00',
      onboarded: true,
      onboardedAt: '2026-11-28T09:05:00+00:00',
      ageConfirmed: true,
      documentsAwaiting: [],
      driverAttested: false,
      locale: 'en',
      acceptInvites: true,
      deletionRequestedAt: null,
    });
  });

  it('reads a new member: not onboarded, the charter and the privacy notice awaiting', () => {
    const state = parseAccountState({
      ...answer,
      onboarded: false,
      onboarded_at: null,
      age_confirmed: false,
      documents_awaiting: [
        { kind: 'charter', version: '1.0' },
        { kind: 'privacy_notice', version: null },
      ],
    });
    expect(state?.onboarded).toBe(false);
    expect(state?.onboardedAt).toBeNull();
    expect(state?.ageConfirmed).toBe(false);
    // A kind with no published text comes with a null version: the first run fails closed on it.
    expect(state?.documentsAwaiting).toEqual([
      { kind: 'charter', version: '1.0' },
      { kind: 'privacy_notice', version: null },
    ]);
  });

  it('reads a running suspension with its end, and a ban', () => {
    const suspended = parseAccountState({
      ...answer,
      status: 'suspended',
      suspended_until: '2026-12-09T22:00:00+00:00',
    });
    expect(suspended?.status).toBe('suspended');
    expect(suspended?.suspendedUntil).toBe('2026-12-09T22:00:00+00:00');
    expect(parseAccountState({ ...answer, status: 'banned' })?.status).toBe('banned');
  });

  it('keeps no staff role, even when the caller has one (the app never shows a role)', () => {
    const state = parseAccountState({ ...answer, roles: ['moderator'] });
    expect(state).not.toBeNull();
    expect(state).not.toHaveProperty('roles');
    expect(JSON.stringify(state)).not.toContain('moderator');
  });

  it('refuses a status the boot cannot route on, such as deleting', () => {
    // assert_not_deleted refuses a member being deleted before the answer is built; a deleting status here
    // would be a server fault, so it is refused rather than read as active.
    expect(parseAccountState({ ...answer, status: 'deleting' })).toBeNull();
    expect(parseAccountState({ ...answer, status: 'Active' })).toBeNull();
  });

  it('refuses a missing or mistyped field, a timestamp that is not one, or an awaiting kind outside the two', () => {
    const partial: Record<string, unknown> = { ...answer };
    delete partial['onboarded'];
    expect(parseAccountState(partial)).toBeNull();
    expect(parseAccountState({ ...answer, onboarded: 'yes' })).toBeNull();
    expect(parseAccountState({ ...answer, age_confirmed: null })).toBeNull();
    expect(parseAccountState({ ...answer, status_changed_at: 'yesterday' })).toBeNull();
    expect(parseAccountState({ ...answer, suspended_until: 12 })).toBeNull();
    expect(
      parseAccountState({
        ...answer,
        documents_awaiting: [{ kind: 'wallet_terms', version: '1' }],
      }),
    ).toBeNull();
    expect(parseAccountState({ ...answer, documents_awaiting: null })).toBeNull();
    expect(parseAccountState({ ...answer, locale: '' })).toBeNull();
  });

  it('refuses what is not an object', () => {
    for (const value of [null, undefined, [], 'active', 1, true]) {
      expect(parseAccountState(value)).toBeNull();
    }
  });

  it('reads the date the server gives for a scheduled deletion, and leaves it out otherwise (B43)', () => {
    const scheduled = parseAccountState({
      ...answer,
      deletion_requested_at: '2026-12-24T09:00:00+00:00',
      deletion_due_at: '2027-01-03T09:00:00+00:00',
    });
    expect(scheduled?.deletionRequestedAt).toBe('2026-12-24T09:00:00+00:00');
    expect(scheduled?.deletionDueAt).toBe('2027-01-03T09:00:00+00:00');
    expect(parseAccountState({ ...answer, deletion_due_at: null })?.deletionDueAt).toBeUndefined();
    expect(parseAccountState(answer)?.deletionDueAt).toBeUndefined();
  });

  it('is malformed when the date is not a timestamp', () => {
    expect(parseAccountState({ ...answer, deletion_due_at: 'soon' })).toBeNull();
  });
});

describe('parseAccountState: the reason category (05 M09, S0-82)', () => {
  it('keeps the code, and reads an answer without one as none', () => {
    expect(parseAccountState({ ...answer, reason_code: 'harassment' })?.reasonCode).toBe(
      'harassment',
    );
    expect(parseAccountState({ ...answer, reason_code: null })?.reasonCode).toBeNull();
    expect(parseAccountState(answer)?.reasonCode).toBeNull();
  });
});
