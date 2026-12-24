// The account deletion's calls (B43 part 5d; 05 M61; 09 §2.6: every answer is parsed with @cousj/schemas before the
// app sees it): get_deletion_blockers() and request_account_deletion(). One call each under the caller's abort
// signal; a server error comes back parsed (03 §1.3), a malformed answer is the `unknown` error.
import { describe, expect, it } from 'vitest';
import {
  getDeletionBlockers,
  requestAccountDeletion,
  type AccountDeletionClient,
} from '../index.ts';

const TRIP = 'a2800000-0000-4000-8000-000000000001';

function client(answer: { data: unknown; error: unknown; status: number }) {
  const calls: string[] = [];
  const signals: AbortSignal[] = [];
  const fake: AccountDeletionClient = {
    rpc(name) {
      calls.push(name);
      return {
        abortSignal: (signal: AbortSignal) => {
          signals.push(signal);
          return Promise.resolve(answer);
        },
      };
    },
  };
  return { fake, calls, signals };
}

describe('getDeletionBlockers', () => {
  it('calls get_deletion_blockers() once and parses the answer', async () => {
    const { fake, calls, signals } = client({
      data: [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }],
      error: null,
      status: 200,
    });
    const own = new AbortController().signal;
    const result = await getDeletionBlockers(fake, own);
    expect(calls).toEqual(['get_deletion_blockers']);
    expect(signals).toEqual([own]);
    expect(result).toEqual({
      data: [{ kind: 'trip_in_progress', id: TRIP, action: 'finish_trip' }],
      error: null,
    });
  });

  it('returns `unknown` for a malformed answer', async () => {
    const { fake } = client({ data: [{ kind: 'x' }], error: null, status: 200 });
    expect(await getDeletionBlockers(fake, new AbortController().signal)).toEqual({
      data: null,
      error: { code: 'unknown', params: {}, hint: null },
    });
  });
});

describe('requestAccountDeletion', () => {
  it('calls request_account_deletion() once and parses the dates and the blockers', async () => {
    const { fake, calls, signals } = client({
      data: {
        requested_at: '2026-12-24T09:00:00+00:00',
        due_at: '2027-01-03T09:00:00+00:00',
        blockers: [],
      },
      error: null,
      status: 200,
    });
    const own = new AbortController().signal;
    const result = await requestAccountDeletion(fake, own);
    expect(calls).toEqual(['request_account_deletion']);
    expect(signals).toEqual([own]);
    expect(result).toEqual({
      data: {
        requestedAt: '2026-12-24T09:00:00+00:00',
        dueAt: '2027-01-03T09:00:00+00:00',
        blockers: [],
      },
      error: null,
    });
  });

  it('returns the parsed refusal: a stale sign-in is reauth_required', async () => {
    const { fake } = client({
      data: null,
      error: {
        code: 'PT401',
        message: 'reauth_required',
        details: null,
        hint: 'errors.reauth_required',
      },
      status: 401,
    });
    expect(await requestAccountDeletion(fake, new AbortController().signal)).toMatchObject({
      data: null,
      error: { code: 'reauth_required' },
    });
  });
});
