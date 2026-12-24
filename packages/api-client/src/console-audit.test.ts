// The console's audit-trail call (B20; 06 §8.2, §10): admin_entity_audit under the caller's abort signal, settled as the
// other reads are (the server's parsed error, a fault, or `unknown` on a malformed answer).
import { describe, expect, it } from 'vitest';
import {
  adminEntityAudit,
  adminListAudit,
  type AuditListClient,
  type EntityAuditClient,
} from '../index.ts';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const AT = '2026-12-21T16:12:33+00:00';
const ROW = { action: 'report.assign', at: AT, actor: null, reason: null, diff: {} };

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: EntityAuditClient = {
    rpc: (name, args) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, calls };
}

const signal = new AbortController().signal;

describe('adminEntityAudit', () => {
  it('asks for the entity and its id and parses the rows', async () => {
    const { client, calls } = rpcClient(() =>
      Promise.resolve({ data: [ROW], error: null, status: 200 }),
    );
    const result = await adminEntityAudit(client, 'report', ID, signal);
    expect(result).toEqual({
      data: [{ action: 'report.assign', at: AT, actor: { kind: 'system' }, reason: null }],
      error: null,
    });
    expect(calls.map((c) => [c.name, c.args])).toEqual([
      ['admin_entity_audit', { p_entity: 'report', p_entity_id: ID }],
    ]);
    expect(calls[0]?.signal).toBe(signal);
  });

  it('settles a refusal as its parsed error', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: { code: 'PT404', message: 'not_found', details: null, hint: 'errors.not_found' },
        status: 404,
      }),
    );
    const result = await adminEntityAudit(client, 'report', ID, signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('not_found');
  });

  it('settles a malformed answer as unknown', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({ data: { rows: [] }, error: null, status: 200 }),
    );
    const result = await adminEntityAudit(client, 'report', ID, signal);
    expect(result.error?.code).toBe('unknown');
  });
});

describe('adminListAudit', () => {
  function listClient(data: unknown) {
    const calls: { name: string; args: unknown }[] = [];
    const client: AuditListClient = {
      rpc: (name, args) => ({
        abortSignal: () => {
          calls.push({ name, args });
          return Promise.resolve({ data, error: null, status: 200 });
        },
      }),
    };
    return { client, calls };
  }

  it('sends the filter, the cursor and the page size', async () => {
    const { client, calls } = listClient({ rows: [], next_cursor: null });
    const cursor = { at: AT, id: 9 };
    const result = await adminListAudit(
      client,
      { filter: { action: 'role.' }, cursor, limit: 25 },
      signal,
    );
    expect(result).toEqual({ data: { rows: [], nextCursor: null }, error: null });
    expect(calls).toEqual([
      {
        name: 'admin_list_audit',
        args: { p_filter: { action: 'role.' }, p_cursor: cursor, p_limit: 25 },
      },
    ]);
  });

  it('settles a malformed answer as unknown', async () => {
    const { client } = listClient([]);
    const result = await adminListAudit(client, { filter: {}, cursor: null, limit: 50 }, signal);
    expect(result.error?.code).toBe('unknown');
  });
});
