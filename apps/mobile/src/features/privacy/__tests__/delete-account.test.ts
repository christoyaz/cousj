// The account deletion's flow (M61; 05 §6.13; B43): ask for the deletion; a sign-in older than the step-up window
// is refused with reauth_required, so the member signs in again, once, and the request is made again; a refusal
// of any other kind stops there. Only a deletion that was scheduled wipes the phone's session. Fictitious data.
import type { DeletionRequest, RpcError, RpcResult } from '@cousj/api-client';
import { deleteAccount, type DeleteDeps } from '../delete-account';

const REQUEST: DeletionRequest = {
  requestedAt: '2026-12-24T09:00:00+00:00',
  dueAt: '2027-01-03T09:00:00+00:00',
  blockers: [],
};
const ok: RpcResult<DeletionRequest> = { data: REQUEST, error: null };
const refused = (
  code: RpcError['code'],
  params: RpcError['params'] = {},
): RpcResult<DeletionRequest> => ({
  data: null,
  error: { code, params, hint: null },
});

function deps(
  answers: RpcResult<DeletionRequest>[],
  stepUp: Awaited<ReturnType<DeleteDeps['stepUp']>> = { kind: 'signedIn' },
) {
  const queue = [...answers];
  const calls: string[] = [];
  const fake: DeleteDeps = {
    request: jest.fn(() => {
      calls.push('request');
      return Promise.resolve(queue.shift() ?? refused('unknown'));
    }),
    stepUp: jest.fn(() => {
      calls.push('stepUp');
      return Promise.resolve(stepUp);
    }),
    wipe: jest.fn(() => {
      calls.push('wipe');
      return Promise.resolve();
    }),
  };
  return { fake, calls };
}

describe('deleteAccount', () => {
  it('schedules the deletion and wipes this phone, with no sign-in asked while the last one is fresh', async () => {
    const { fake, calls } = deps([ok]);
    expect(await deleteAccount(fake)).toEqual({ kind: 'done', dueAt: REQUEST.dueAt });
    expect(calls).toEqual(['request', 'wipe']);
  });

  it('asks the member to sign in again after reauth_required, once, and then asks again', async () => {
    const { fake, calls } = deps([refused('reauth_required'), ok]);
    expect(await deleteAccount(fake)).toEqual({ kind: 'done', dueAt: REQUEST.dueAt });
    expect(calls).toEqual(['request', 'stepUp', 'request', 'wipe']);
  });

  it('stops when the member backs out of the sign-in: nothing is wiped, nothing asked again', async () => {
    const { fake, calls } = deps([refused('reauth_required'), ok], { kind: 'cancelled' });
    expect(await deleteAccount(fake)).toEqual({ kind: 'cancelled' });
    expect(calls).toEqual(['request', 'stepUp']);
  });

  it('says the sign-in failed when it did, with what it said', async () => {
    const { fake, calls } = deps([refused('reauth_required'), ok], {
      kind: 'failed',
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    expect(await deleteAccount(fake)).toEqual({
      kind: 'stepUpFailed',
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    expect(calls).toEqual(['request', 'stepUp']);
  });

  it('does not sign the member in a second time when the server still asks for it', async () => {
    const { fake, calls } = deps([refused('reauth_required'), refused('reauth_required')]);
    const outcome = await deleteAccount(fake);
    expect(outcome).toMatchObject({ kind: 'stepUpFailed', error: { code: 'reauth_required' } });
    expect(calls).toEqual(['request', 'stepUp', 'request']);
  });

  it('hands any other refusal back as it came, with nothing wiped', async () => {
    const { fake, calls } = deps([refused('invalid_state', { reason: 'seat_appeared' })]);
    expect(await deleteAccount(fake)).toEqual({
      kind: 'refused',
      error: { code: 'invalid_state', params: { reason: 'seat_appeared' }, hint: null },
    });
    expect(calls).toEqual(['request']);
  });

  it('settles with a refusal when the request throws', async () => {
    const { fake } = deps([ok]);
    fake.request = jest.fn(() => Promise.reject(new Error('boom')));
    expect(await deleteAccount(fake)).toMatchObject({
      kind: 'refused',
      error: { code: 'unknown' },
    });
  });

  it('still reports the deletion as done when the wipe throws: the server has ended the sessions', async () => {
    const { fake } = deps([ok]);
    fake.wipe = jest.fn(() => Promise.reject(new Error('boom')));
    expect(await deleteAccount(fake)).toEqual({ kind: 'done', dueAt: REQUEST.dueAt });
  });

  it('settles with a failed sign-in when the step-up throws, and asks nothing again', async () => {
    const { fake, calls } = deps([refused('reauth_required'), ok]);
    fake.stepUp = jest.fn(() => Promise.reject(new Error('boom')));
    expect(await deleteAccount(fake)).toMatchObject({
      kind: 'stepUpFailed',
      error: { code: 'unknown' },
    });
    expect(calls).toEqual(['request']);
  });

  it('stops when the sign-in was another account: no second request, nothing wiped here', async () => {
    const { fake, calls } = deps([refused('reauth_required'), ok], { kind: 'differentAccount' });
    expect(await deleteAccount(fake)).toEqual({ kind: 'differentAccount' });
    expect(calls).toEqual(['request', 'stepUp']);
  });
});
