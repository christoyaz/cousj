// The console's settings calls (B45 part 2; 06 §9.9, §9.10, §10): admin_list_settings and admin_update_settings under
// the caller's abort signal, settled as the other calls do (the server's parsed error with its parameters, a fault,
// or `unknown` on a malformed answer).
import { describe, expect, it } from 'vitest';
import {
  adminListSettings,
  adminSettingsHistory,
  adminUpdateSettings,
  type HistorySettingsClient,
  type ListSettingsClient,
  type UpdateSettingsClient,
} from '../index.ts';

const AT = '2026-12-18T08:00:00+00:00';
const rowOf = {
  key: 'late.grace_s',
  value: 300,
  value_schema: { type: 'integer', unit: 'seconds', minimum: 0, maximum: 604800 },
  editable: true,
  group: 'late',
  phase: 'Core',
  description_key: 'settings.late.grace_s.help',
  version: 1,
  updated_at: AT,
  reason: null,
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return answer();
      },
    }),
  } as unknown as ListSettingsClient & UpdateSettingsClient & HistorySettingsClient;
  return { client, calls };
}

const signal = new AbortController().signal;

describe('adminListSettings', () => {
  it('reads every group when none is named, and one group when it is', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: [rowOf], error: null, status: 200 }),
    );
    expect(await adminListSettings(client, null, signal)).toEqual({ data: [rowOf], error: null });
    await adminListSettings(client, 'late', signal);
    expect(calls.map((c) => [c.name, c.args])).toEqual([
      ['admin_list_settings', {}],
      ['admin_list_settings', { p_group: 'late' }],
    ]);
    expect(calls[0]?.signal).toBe(signal);
  });

  it('settles a refusal as its parsed error and a malformed answer as unknown', async () => {
    const refused = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: { code: 'PT403', message: 'forbidden', details: null, hint: 'errors.forbidden' },
        status: 403,
      }),
    );
    expect((await adminListSettings(refused.client, null, signal)).error?.code).toBe('forbidden');
    const bad = rpcClient(() =>
      Promise.resolve({ data: { no: 'list' }, error: null, status: 200 }),
    );
    expect((await adminListSettings(bad.client, null, signal)).error?.code).toBe('unknown');
  });
});

describe('adminUpdateSettings', () => {
  const changes = [{ key: 'late.grace_s', value: 240, expected_version: 1 }];
  const saved = [{ key: 'late.grace_s', value: 240, version: 2, updated_at: AT }];

  it('sends the changes and the one reason, and returns the new versions', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: saved, error: null, status: 200 }),
    );
    const result = await adminUpdateSettings(
      client,
      { changes, reason: 'Shorter grace for the demo' },
      signal,
    );
    expect(result).toEqual({ data: saved, error: null });
    expect(calls).toEqual([
      {
        name: 'admin_update_settings',
        args: { p_changes: changes, p_reason: 'Shorter grace for the demo' },
        signal,
      },
    ]);
  });

  it('carries a version conflict with the key and the version now stored', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: {
          code: 'PT409',
          message: 'version_conflict',
          details: '{"key": "late.grace_s", "version": 5}',
          hint: 'errors.version_conflict',
        },
        status: 409,
      }),
    );
    const result = await adminUpdateSettings(client, { changes, reason: 'Shorter grace' }, signal);
    expect(result.error?.code).toBe('version_conflict');
    expect(result.error?.params).toEqual({ key: 'late.grace_s', version: 5 });
  });
});

describe('adminSettingsHistory', () => {
  const versions = [
    { version: 2, old: 600, new: 300, reason: 'Back to the default', at: AT },
    { version: 1, old: 300, new: 600, reason: 'Longer grace for the demo', at: AT },
  ];

  it('reads the versions of one key under the caller signal', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: versions, error: null, status: 200 }),
    );
    expect(await adminSettingsHistory(client, 'late.grace_s', signal)).toEqual({
      data: versions,
      error: null,
    });
    expect(calls).toEqual([
      { name: 'admin_settings_history', args: { p_key: 'late.grace_s' }, signal },
    ]);
  });

  it('settles a refusal as its parsed error and a malformed answer as unknown', async () => {
    const refused = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: {
          code: 'PT404',
          message: 'not_found',
          details: '{"key": "nope"}',
          hint: 'errors.not_found',
        },
        status: 404,
      }),
    );
    const missing = await adminSettingsHistory(refused.client, 'nope', signal);
    expect(missing.error?.code).toBe('not_found');
    const malformed = rpcClient(() =>
      Promise.resolve({ data: [{ version: 'two' }], error: null, status: 200 }),
    );
    const result = await adminSettingsHistory(malformed.client, 'late.grace_s', signal);
    expect(result.error?.code).toBe('unknown');
  });
});
