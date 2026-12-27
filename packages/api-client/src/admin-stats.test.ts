import { describe, expect, it } from 'vitest';
import { adminStats, createClient, type Database, type StatsClient } from '../index.ts';

const CAMPUS = '00000000-0000-4000-8000-0000000000c1';
const body = {
  from: '2026-12-01',
  to: '2026-12-07',
  campus_id: null,
  members: { total: 1, new: 0, active: 0, active_drivers: 0, by_role: null },
  trips: { published: 0, completed: 0, cancelled_by_driver: 0, cancelled_late: 0 },
  seats: { offered: 0, booked: 0, fill_rate: null },
  requests: { created: 0, accepted: 0, declined: 0, expired: 0, withdrawn: 0 },
  reliability: { late_cancel: 0, no_show: 0, late_arrival: 0 },
  reports: { opened: 0, closed: 0, median_first_action_h: null },
  sanctions: { warn: 0, suspend: 0, ban: 0 },
  impact: null,
  by_campus: [],
};

function rpcClient(data: unknown) {
  const calls: { name: string; args: unknown }[] = [];
  const client: StatsClient = {
    rpc: (name, args) => ({
      abortSignal: () => {
        calls.push({ name, args });
        return Promise.resolve({ data, error: null, status: 200 });
      },
    }),
  };
  return { client, calls };
}

const signal = new AbortController().signal;
const period = { from: '2026-12-01', to: '2026-12-07' };

describe('adminStats', () => {
  it('asks for every campus without a campus argument', async () => {
    const { client, calls } = rpcClient(body);
    await expect(adminStats(client, { ...period, campusId: null }, signal)).resolves.toEqual({
      data: body,
      error: null,
    });
    expect(calls).toEqual([
      { name: 'admin_stats', args: { p_from: '2026-12-01', p_to: '2026-12-07' } },
    ]);
  });

  it('names the campus picked', async () => {
    const { client, calls } = rpcClient(body);
    await adminStats(client, { ...period, campusId: CAMPUS }, signal);
    expect(calls[0]?.args).toEqual({
      p_from: '2026-12-01',
      p_to: '2026-12-07',
      p_campus_id: CAMPUS,
    });
  });

  it('is a fault on a malformed answer', async () => {
    const { client } = rpcClient({ ...body, trips: null });
    await expect(adminStats(client, { ...period, campusId: null }, signal)).resolves.toMatchObject({
      error: { code: 'unknown' },
    });
  });

  it('fits the generated client', () => {
    const real = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const typed: StatsClient = real;
    expect(typed).toBe(real);
  });
});
