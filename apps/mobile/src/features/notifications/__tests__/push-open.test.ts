// A tapped push's target (05 §11 Tap; 03 §3.20 as built: the push's data is `{type, id, url?}`, and the app
// reads the target from the inbox row's type and ctx by that id). Fictitious ids only.
import type { NotificationListClient } from '@cousj/api-client';
import { INBOX, pushTarget, readPushId } from '../push-open';

const ID = '00000000-0000-4000-8000-000000000021';
const TRIP = '3c5e7a9b-1d2f-4a6b-8c9d-0e1f2a3b4c5d';
const REQUEST = '7b9d1f3a-5c7e-4a9b-8d1f-3a5c7e9b1d2f';

type Answer = { data: unknown; error: unknown; status: number };
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const row = (id: string, type: string, ctx: Record<string, unknown>) => ({
  id,
  type,
  ctx,
  deep_link: null,
  created_at: '2026-12-15T07:00:00Z',
  read_at: null,
});

function client(answer: Answer | Promise<Answer> | (() => Promise<Answer>)) {
  const calls: { name: string; args: unknown }[] = [];
  const fake = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => {
        calls.push({ name, args });
        return typeof answer === 'function' ? answer() : Promise.resolve(answer);
      },
    }),
  } as unknown as NotificationListClient;
  return { client: fake, calls };
}
const signal = new AbortController().signal;

describe('readPushId: the inbox row a push names', () => {
  it('reads the id of the data notify-dispatch sends', () => {
    expect(readPushId({ type: 'request.created', id: ID })).toBe(ID);
    expect(readPushId({ type: 'reminder.t60', id: ID, url: 'cousj://trip/x' })).toBe(ID);
  });

  it('is null for anything else: no data, no id, a malformed id', () => {
    for (const data of [
      null,
      undefined,
      'x',
      42,
      {},
      { id: 42 },
      { id: 'not-an-id' },
      { id: `${ID}/../x` },
    ]) {
      expect(readPushId(data)).toBeNull();
    }
  });
});

describe('pushTarget: where a tap leads', () => {
  it('reads the newest page once and opens the screen of the row the push names', async () => {
    const { client: fake, calls } = client(
      ok({
        notifications: [row(ID, 'request.created', { request_id: REQUEST, trip_id: TRIP })],
        has_more: false,
      }),
    );
    await expect(pushTarget(fake, ID, signal)).resolves.toEqual({
      pathname: '/request/[requestId]',
      params: { requestId: REQUEST },
    });
    expect(calls).toEqual([{ name: 'list_notifications', args: { p_limit: 50 } }]);
  });

  it('opens the trip with the changes sheet asked for, for a trip.edited push (M32)', async () => {
    const { client: fake } = client(
      ok({ notifications: [row(ID, 'trip.edited', { trip_id: TRIP })], has_more: false }),
    );
    await expect(pushTarget(fake, ID, signal)).resolves.toEqual({
      pathname: '/trip/[tripId]',
      params: { tripId: TRIP, sheet: 'changes' },
    });
  });

  it('opens the trip with the wrap-up sheet for a wrap-up type (M40)', async () => {
    const { client: fake } = client(
      ok({ notifications: [row(ID, 'arrival.recorded', { trip_id: TRIP })], has_more: false }),
    );
    await expect(pushTarget(fake, ID, signal)).resolves.toEqual({
      pathname: '/trip/[tripId]',
      params: { tripId: TRIP, sheet: 'wrapUp' },
    });
  });

  it('opens the inbox when the row is not on the newest page, its ctx is malformed, or the read fails', async () => {
    const other = '00000000-0000-4000-8000-000000000022';
    const answers: (() => Promise<Answer>)[] = [
      () =>
        Promise.resolve(
          ok({
            notifications: [row(other, 'request.created', { request_id: REQUEST })],
            has_more: true,
          }),
        ),
      () =>
        Promise.resolve(
          ok({
            notifications: [row(ID, 'request.created', { request_id: 'nope' })],
            has_more: false,
          }),
        ),
      () =>
        Promise.resolve({
          data: null,
          error: { message: 'TypeError: Network request failed' },
          status: 0,
        }),
      () => Promise.reject(new Error('client threw')),
    ];
    for (const answer of answers) {
      const { client: fake } = client(answer);
      await expect(pushTarget(fake, ID, signal)).resolves.toEqual(INBOX);
    }
  });
});
