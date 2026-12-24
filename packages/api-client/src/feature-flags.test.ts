// A feature flag is a `member` row of app_settings, read directly after sign-in (05 §4.5; 02 §6.11.8):
// get_public_config() holds no features.* key.
import { describe, expect, it } from 'vitest';
import { createClient, getFeatureFlag, type Database, type FeatureFlagClient } from '../index.ts';

type Answer = { data: unknown; error: unknown; status: number };

function tableClient(answer: Answer) {
  const calls: unknown[] = [];
  const client = {
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (column: string, value: string) => ({
          abortSignal: () => ({
            maybeSingle: () => {
              calls.push([table, columns, column, value]);
              return Promise.resolve(answer);
            },
          }),
        }),
      }),
    }),
  } as unknown as FeatureFlagClient;
  return { client, calls };
}

const signal = () => new AbortController().signal;
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

describe('getFeatureFlag', () => {
  it('reads features.<name> and is on only for true', async () => {
    const { client, calls } = tableClient(ok({ value: true }));
    expect(await getFeatureFlag(client, 'pricing', signal())).toEqual({ data: true, error: null });
    expect(calls).toEqual([['app_settings', 'value', 'key', 'features.pricing']]);
  });

  it.each([
    ['false', { value: false }],
    ['the text "true"', { value: 'true' }],
    ['no row', null],
  ])('is off for %s (fails closed, 03 §1.2)', async (_name, data) => {
    const { client } = tableClient(ok(data));
    expect(await getFeatureFlag(client, 'pricing', signal())).toEqual({ data: false, error: null });
  });

  it('a failed read is an error, not "off"', async () => {
    const { client } = tableClient({ data: null, error: { message: 'boom' }, status: 500 });
    expect((await getFeatureFlag(client, 'pricing', signal())).data).toBeNull();
  });

  it('a typed SupabaseClient has the read', () => {
    const real = createClient<Database>('http://127.0.0.1:54321', 'sb_publishable_test');
    const client: FeatureFlagClient = real;
    expect(client).toBeDefined();
  });
});
