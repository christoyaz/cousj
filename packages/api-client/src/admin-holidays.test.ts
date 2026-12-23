// The console's calendar calls (C08; 06 §9.8): the arguments the server names, the caller's abort signal, and the
// answers settled as the other reads are.
import { describe, expect, it } from 'vitest';
import {
  adminDeleteHoliday,
  adminListHolidays,
  adminPreviewHoliday,
  adminUpsertHoliday,
  type HolidayClient,
} from '../index.ts';

const ID = '00000000-0000-4000-8000-0000000000a1';
const CAMPUS = '00000000-0000-4000-8000-0000000000c1';
const AT = '2026-12-23T08:00:00+00:00';
const row = {
  id: ID,
  local_date: '2027-01-06',
  campus_id: null,
  campus_code: null,
  campus_short_name: null,
  name: 'Armenian Christmas',
  kind: 'public',
  confirmed: true,
  source_url: null,
  note: null,
  updated_at: AT,
};
const counted = { ...row, existing_occurrences: 2, booked_passengers: 1 };

function rpcClient(data: unknown, error: unknown = null, status = 200) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: HolidayClient = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return Promise.resolve({ data, error, status });
      },
    }),
  };
  return { client, calls };
}

const signal = new AbortController().signal;

describe('adminListHolidays', () => {
  it('sends the campus only when one is chosen', async () => {
    const all = rpcClient([row]);
    expect(await adminListHolidays(all.client, null, signal)).toEqual({ data: [row], error: null });
    await adminListHolidays(all.client, CAMPUS, signal);
    expect(all.calls.map((call) => call.args)).toEqual([{}, { p_campus_id: CAMPUS }]);
    expect(all.calls[0]?.signal).toBe(signal);
  });

  it('answers unknown for a malformed row', async () => {
    const { client } = rpcClient([{ ...row, local_date: 'soon' }]);
    expect((await adminListHolidays(client, null, signal)).error?.code).toBe('unknown');
  });
});

describe('adminPreviewHoliday and adminUpsertHoliday', () => {
  it('previews as a dry run with no reason, and a new row has no id yet', async () => {
    const { client, calls } = rpcClient({ ...counted, id: null, updated_at: null });
    const answer = await adminPreviewHoliday(client, { holiday: { name: 'X day' } }, signal);
    expect(answer.data?.booked_passengers).toBe(1);
    expect(calls[0]?.args).toEqual({
      p_holiday: { name: 'X day' },
      p_cancel_booked: false,
      p_dry_run: true,
    });
  });

  it('saves with the reason and the box', async () => {
    const { client, calls } = rpcClient(counted);
    const input = { holiday: { id: ID }, cancelBooked: true, reason: 'ten characters' };
    expect((await adminUpsertHoliday(client, input, signal)).data).toEqual(counted);
    expect(calls[0]?.args).toEqual({
      p_holiday: { id: ID },
      p_cancel_booked: true,
      p_reason: 'ten characters',
      p_dry_run: false,
    });
  });

  it('gives the server refusal', async () => {
    const error = { code: 'PT409', message: 'duplicate_holiday', details: null, hint: null };
    const { client } = rpcClient(null, error, 409);
    const answer = await adminPreviewHoliday(client, { holiday: {} }, signal);
    expect(answer.error?.code).toBe('duplicate_holiday');
  });
});

describe('adminDeleteHoliday', () => {
  it('sends the row and the reason and accepts an empty answer', async () => {
    const { client, calls } = rpcClient(null, null, 204);
    const input = { holidayId: ID, reason: 'ten characters' };
    expect(await adminDeleteHoliday(client, input, signal)).toEqual({ data: true, error: null });
    expect(calls[0]?.args).toEqual({ p_id: ID, p_reason: 'ten characters' });
  });
});
