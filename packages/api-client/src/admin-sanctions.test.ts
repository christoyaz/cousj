// The console's five sanction calls (B40; 06 §9.3, §10): what each sends and how each answer settles. The abort
// signal is passed to the call, an error settles as the server's parsed error and a malformed answer as `unknown`.
import { describe, expect, it } from 'vitest';
import {
  adminApplySanction,
  adminGetMember,
  adminLiftSanction,
  adminPreviewSanction,
  adminSearchMembers,
} from './admin-sanctions.ts';

const ID = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const ACTION = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const REQUEST = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

function fake(answer: { data: unknown; error: unknown; status: number }) {
  const calls: { name: string; args: unknown; signal: AbortSignal | null }[] = [];
  const client = {
    rpc: (name: string, args: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return Promise.resolve(answer);
      },
    }),
  };
  return { client, calls };
}
const ok = (data: unknown) => ({ data, error: null, status: 200 });
const signal = new AbortController().signal;

describe('adminSearchMembers', () => {
  it('sends the mode and the query and parses the hits', async () => {
    const { client, calls } = fake(
      ok({
        rows: [{ user_id: ID, display_name: 'Maya K', account_status: 'active' }],
        more_results: false,
      }),
    );
    const result = await adminSearchMembers(client, { mode: 'name', query: 'Maya' }, signal);
    expect(calls).toEqual([
      { name: 'admin_search_users', args: { p_mode: 'name', p_query: 'Maya' }, signal },
    ]);
    expect(result.error).toBeNull();
    expect(result.data?.rows[0]?.display_name).toBe('Maya K');
  });
});

describe('adminGetMember and adminPreviewSanction', () => {
  it('read one member and preview one step', async () => {
    const member = fake(
      ok({
        user_id: ID,
        display_name: 'Maya K',
        account_status: 'active',
        suspended_until: null,
        staff_roles: [],
      }),
    );
    expect((await adminGetMember(member.client, ID, signal)).data?.display_name).toBe('Maya K');
    expect(member.calls[0]).toMatchObject({ name: 'admin_get_user', args: { p_user_id: ID } });

    const preview = fake(
      ok({
        trips_cancelled: 0,
        bookings_cancelled: 0,
        passengers_affected: 0,
        series_affected: 0,
        held_amount_returned_minor: 0,
        suggested: 'warn',
      }),
    );
    const result = await adminPreviewSanction(preview.client, ID, 'suspend_30d', signal);
    expect(preview.calls[0]).toMatchObject({
      name: 'admin_preview_sanction',
      args: { p_user_id: ID, p_action: 'suspend_30d' },
    });
    expect(result.data?.suggested).toBe('warn');
  });

  it('settles a refusal as the server error and a malformed answer as unknown', async () => {
    const refused = fake({
      data: null,
      error: { code: 'PT403', message: 'forbidden', details: null, hint: 'errors.forbidden' },
      status: 403,
    });
    expect((await adminGetMember(refused.client, ID, signal)).error?.code).toBe('forbidden');
    const bad = fake(ok({ nope: true }));
    expect((await adminPreviewSanction(bad.client, ID, 'warn', signal)).error?.code).toBe(
      'unknown',
    );
  });
});

describe('adminApplySanction', () => {
  const applied = {
    action_id: ACTION,
    action: 'warn',
    ends_at: null,
    status: 'active',
    trips_cancelled: 0,
    bookings_cancelled: 0,
    reports_actioned: 1,
  };

  it('sends every argument, the message as absent when there is none', async () => {
    const { client, calls } = fake(ok(applied));
    const input = {
      userId: ID,
      action: 'warn' as const,
      reason: 'Asked a rider for cash twice.',
      userMessage: null,
      reportIds: [ACTION],
      clientRequestId: REQUEST,
    };
    const result = await adminApplySanction(client, input, signal);
    expect(calls[0]).toEqual({
      name: 'admin_apply_sanction',
      signal,
      args: {
        p_user_id: ID,
        p_action: 'warn',
        p_reason: 'Asked a rider for cash twice.',
        p_report_ids: [ACTION],
        p_client_request_id: REQUEST,
      },
    });
    expect(result.data?.reports_actioned).toBe(1);

    await adminApplySanction(client, { ...input, userMessage: 'Please keep it civil.' }, signal);
    expect(calls[1]?.args).toEqual({
      ...(calls[0]?.args as object),
      p_user_message: 'Please keep it civil.',
    });

    await adminApplySanction(client, { ...input, reasonCode: 'harassment' }, signal);
    expect(calls[2]?.args).toEqual({ ...(calls[0]?.args as object), p_reason_code: 'harassment' });
  });
});

describe('adminLiftSanction', () => {
  it('sends the action, the reason and the request id', async () => {
    const { client, calls } = fake(
      ok({ action_id: REQUEST, lifts_action_id: ACTION, status: 'active', suspended_until: null }),
    );
    const result = await adminLiftSanction(
      client,
      { actionId: ACTION, reason: 'Mistaken identity, confirmed.', clientRequestId: REQUEST },
      signal,
    );
    expect(calls[0]).toEqual({
      name: 'admin_lift_sanction',
      signal,
      args: {
        p_moderation_action_id: ACTION,
        p_reason: 'Mistaken identity, confirmed.',
        p_client_request_id: REQUEST,
      },
    });
    expect(result.data?.status).toBe('active');
  });
});
