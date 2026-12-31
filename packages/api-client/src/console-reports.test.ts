import { describe, expect, it } from 'vitest';
import {
  adminAssignReport,
  adminDismissReport,
  adminEscalateReport,
  adminGetReport,
  adminGetReportPhoto,
  adminRemovePhoto,
  adminGetReportConversation,
  adminLiftDepartedBan,
  adminListReports,
  adminSanctionDeparted,
  adminRemoveMessage,
  adminSecurityCancel,
  adminReopenReport,
  createClient,
  type DepartedClient,
  reportFilterArgs,
  type Database,
  type GetReportClient,
  type ListReportsClient,
  type ReportConversationClient,
  type SecurityCancelClient,
  type ReportActionClient,
} from '../index.ts';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const AT = '2026-12-16T06:12:00+00:00';

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const client: ListReportsClient & GetReportClient & ReportActionClient & DepartedClient = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        calls.push({ name, args, signal });
        return answer();
      },
    }),
  };
  return { client, calls };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });

const REPORT = {
  id: ID,
  target_kind: 'member',
  category: 'spam',
  source: 'chat',
  status: 'open',
  escalated: false,
  created_at: AT,
  target: { user_id: ID, display_name: 'Maya Khoury' },
  reporter: null,
  assigned_to: null,
  note: null,
  resolution_reason: null,
  updated_at: AT,
  closed_at: null,
  has_conversation: false,
  evidence: null,
  target_history: {
    account_status: 'active',
    reports_received_12m: 0,
    blocking_cancellations: 0,
    sanctions: [],
  },
  related: [],
};

describe('reportFilterArgs (06 §9.3: the queue defaults)', () => {
  it('sends the default status set, any escalation and any assignee, and no category or source', () => {
    expect(reportFilterArgs({})).toEqual({
      status: ['open', 'in_review', 'escalated'],
      escalated: 'any',
      assigned: 'any',
    });
  });

  it('sends what the staff member chose, and only a category or a source that was chosen', () => {
    expect(
      reportFilterArgs({
        status: ['dismissed'],
        escalated: 'no',
        category: 'spam',
        source: 'trip',
        assigned: 'me',
      }),
    ).toEqual({
      status: ['dismissed'],
      escalated: 'no',
      category: 'spam',
      source: 'trip',
      assigned: 'me',
    });
  });
});

describe('adminListReports', () => {
  const page = { rows: [], next_cursor: null };

  it('calls admin_list_reports with the filter, the cursor and the limit, and parses the page', async () => {
    const { client, calls } = rpcClient(ok(page));
    const controller = new AbortController();
    const result = await adminListReports(
      client,
      { filter: { category: 'spam' }, cursor: 'abc=', limit: 50 },
      controller.signal,
    );
    expect(result).toEqual({ data: { rows: [], nextCursor: null }, error: null });
    expect(calls).toEqual([
      {
        name: 'admin_list_reports',
        args: {
          p_filter: {
            status: ['open', 'in_review', 'escalated'],
            escalated: 'any',
            assigned: 'any',
            category: 'spam',
          },
          p_cursor: 'abc=',
          p_limit: 50,
        },
        signal: controller.signal,
      },
    ]);
  });

  it('sends no cursor for the first page', async () => {
    const { client, calls } = rpcClient(ok(page));
    await adminListReports(
      client,
      { filter: {}, cursor: null, limit: 25 },
      new AbortController().signal,
    );
    expect(calls[0]?.args).not.toHaveProperty('p_cursor');
  });

  it("returns the server's error, the unknown error on a malformed page and a timeout on abort", async () => {
    const refused = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: { code: 'PT403', message: 'forbidden', details: null, hint: 'errors.forbidden' },
        status: 403,
      }),
    );
    const request = { filter: {}, cursor: null, limit: 25 } as const;
    expect(
      (await adminListReports(refused.client, request, new AbortController().signal)).error?.code,
    ).toBe('forbidden');
    const malformed = rpcClient(ok({ rows: [{ id: 'x' }], next_cursor: null }));
    expect(await adminListReports(malformed.client, request, new AbortController().signal)).toEqual(
      {
        data: null,
        error: { code: 'unknown', params: {}, hint: null },
      },
    );
    const fault = rpcClient(() =>
      Promise.resolve({ data: null, error: { message: 'TypeError: fetch failed' }, status: 0 }),
    );
    const aborted = new AbortController();
    aborted.abort();
    expect((await adminListReports(fault.client, request, aborted.signal)).error?.code).toBe(
      'timeout',
    );
  });
});

describe('adminGetReport', () => {
  it('returns the parsed report on success', async () => {
    const { client } = rpcClient(ok(REPORT));
    const result = await adminGetReport(client, ID, new AbortController().signal);
    expect(result.error).toBeNull();
    expect(result.data).toMatchObject({ id: ID, category: 'spam', evidence: null, reporter: null });
    expect(result.data?.target).toEqual({ id: ID, displayName: 'Maya Khoury' });
  });

  it('calls admin_get_report with the id and settles a malformed answer as unknown', async () => {
    const { client, calls } = rpcClient(ok({ id: ID, created_at: AT }));
    const controller = new AbortController();
    const result = await adminGetReport(client, ID, controller.signal);
    expect(result.error?.code).toBe('unknown');
    expect(calls).toEqual([
      { name: 'admin_get_report', args: { p_report_id: ID }, signal: controller.signal },
    ]);
  });

  it('returns not_found for a report the caller may not see', async () => {
    const { client } = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: { code: 'PT404', message: 'not_found', details: null, hint: 'errors.not_found' },
        status: 404,
      }),
    );
    expect((await adminGetReport(client, ID, new AbortController().signal)).error?.code).toBe(
      'not_found',
    );
  });
});

describe('the typed client', () => {
  it('fits the reads and the four actions as it is (checked by tsc)', () => {
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const lister: ListReportsClient = client;
    const getter: GetReportClient = client;
    const actor: ReportActionClient = client;
    expect(lister).toBe(client);
    expect(getter).toBe(client);
    expect(actor).toBe(client);
  });
});

const ACTION = {
  id: ID,
  status: 'in_review',
  escalated: false,
  closed_at: null,
  updated_at: AT,
  assigned_to: { user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f', display_name: 'Lina Fares' },
};
const REASON = 'The evidence is clear enough.';

describe('the four report actions', () => {
  it('takes a report for the caller and releases it with a null assignee', async () => {
    const take = rpcClient(ok(ACTION));
    const taken = await adminAssignReport(
      take.client,
      ID,
      ACTION.assigned_to.user_id,
      new AbortController().signal,
    );
    expect(take.calls[0]).toMatchObject({
      name: 'admin_assign_report',
      args: { p_report_id: ID, p_assignee: ACTION.assigned_to.user_id },
    });
    expect(taken.data).toMatchObject({
      status: 'in_review',
      assignedTo: { displayName: 'Lina Fares' },
    });
    const release = rpcClient(ok({ ...ACTION, status: 'open', assigned_to: null }));
    const released = await adminAssignReport(
      release.client,
      ID,
      null,
      new AbortController().signal,
    );
    expect(release.calls[0]?.args).toEqual({ p_report_id: ID, p_assignee: null });
    expect(released.data).toMatchObject({ status: 'open', assignedTo: null });
  });

  it.each([
    ['admin_dismiss_report', adminDismissReport],
    ['admin_escalate_report', adminEscalateReport],
    ['admin_reopen_report', adminReopenReport],
  ] as const)('%s sends the report and the reason, under the caller signal', async (name, call) => {
    const { client, calls } = rpcClient(ok(ACTION));
    const signal = new AbortController().signal;
    const answer = await call(client, ID, REASON, signal);
    expect(calls).toEqual([{ name, args: { p_report_id: ID, p_reason: REASON }, signal }]);
    expect(answer.data).toMatchObject({
      id: ID,
      status: 'in_review',
      assignedTo: { displayName: 'Lina Fares' },
    });
  });

  it('hands back the server error and an unknown error for a malformed answer', async () => {
    const refused = rpcClient(() =>
      Promise.resolve({
        data: null,
        error: {
          code: 'PT409',
          message: 'invalid_state',
          details: null,
          hint: 'errors.invalid_state',
        },
        status: 409,
      }),
    );
    const no = await adminDismissReport(refused.client, ID, REASON, new AbortController().signal);
    expect(no.error?.code).toBe('invalid_state');
    const odd = rpcClient(ok({ id: ID }));
    const bad = await adminEscalateReport(odd.client, ID, REASON, new AbortController().signal);
    expect(bad.error?.code).toBe('unknown');
  });
});

describe('the report conversation calls', () => {
  function conversationClient(answer: Answer) {
    const { client, calls } = rpcClient(answer);
    return { client: client as unknown as ReportConversationClient, calls };
  }

  it('reads the conversation with a reason, under the caller signal', async () => {
    const { client, calls } = conversationClient(ok({ messages: [], truncated: false }));
    const signal = new AbortController().signal;
    const answer = await adminGetReportConversation(client, ID, REASON, signal);
    expect(calls).toEqual([
      {
        name: 'admin_get_report_conversation',
        args: { p_report_id: ID, p_reason: REASON },
        signal,
      },
    ]);
    expect(answer.data).toEqual({ messages: [], truncated: false });
  });

  it('removes a message by number, with the reason and the request id', async () => {
    const { client, calls } = conversationClient(ok({ action_id: ID, message_id: 41 }));
    const signal = new AbortController().signal;
    const answer = await adminRemoveMessage(
      client,
      { reportId: ID, messageId: '41', reason: REASON, clientRequestId: ID },
      signal,
    );
    expect(calls).toEqual([
      {
        name: 'admin_remove_message',
        args: { p_report_id: ID, p_message_id: 41, p_reason: REASON, p_client_request_id: ID },
        signal,
      },
    ]);
    expect(answer.data).toEqual({ actionId: ID, messageId: '41' });
  });

  it('answers unknown for a malformed conversation', async () => {
    const { client } = conversationClient(ok({ messages: 'no' }));
    const answer = await adminGetReportConversation(
      client,
      ID,
      REASON,
      new AbortController().signal,
    );
    expect(answer.error?.code).toBe('unknown');
  });
});

describe('adminSecurityCancel', () => {
  const DONE = { action_id: ID, trips_cancelled: 1, bookings_cancelled: 2, requests_cancelled: 0 };
  const request = {
    tripId: ID,
    scope: 'occurrence' as const,
    reason: REASON,
    userMessage: null,
    reportIds: [ID],
    clientRequestId: ID,
  };

  it('sends the trip, the scope, the reason and the named reports; no message when none was written', async () => {
    const { client, calls } = rpcClient(ok(DONE));
    const signal = new AbortController().signal;
    const answer = await adminSecurityCancel(
      client as unknown as SecurityCancelClient,
      request,
      signal,
    );
    expect(calls).toEqual([
      {
        name: 'admin_security_cancel',
        args: {
          p_trip_id: ID,
          p_scope: 'occurrence',
          p_reason: REASON,
          p_report_ids: [ID],
          p_client_request_id: ID,
        },
        signal,
      },
    ]);
    expect(answer.data).toMatchObject({ tripsCancelled: 1, bookingsCancelled: 2 });
  });

  it('sends the message to the members when there is one', async () => {
    const { client, calls } = rpcClient(ok(DONE));
    await adminSecurityCancel(
      client as unknown as SecurityCancelClient,
      { ...request, scope: 'series_future', userMessage: 'Fictitious note.' },
      new AbortController().signal,
    );
    expect(calls[0]?.args).toMatchObject({
      p_scope: 'series_future',
      p_user_message: 'Fictitious note.',
    });
  });
});

describe('the calls on a deleted member’s report (B40)', () => {
  it('sends the decision with its step and reason', async () => {
    const { client, calls } = rpcClient(ok({ report_id: ID, action: 'ban', ends_at: null }));
    const { data } = await adminSanctionDeparted(
      client,
      ID,
      'ban',
      REASON,
      new AbortController().signal,
    );
    expect(data).toEqual({ reportId: ID, action: 'ban', endsAt: null });
    expect(calls.map((c) => [c.name, c.args])).toEqual([
      ['admin_sanction_departed', { p_report_id: ID, p_action: 'ban', p_reason: REASON }],
    ]);
  });

  it('sends the lift of the ban', async () => {
    const { client, calls } = rpcClient(ok({ report_id: ID, still_banned: false }));
    const { data } = await adminLiftDepartedBan(client, ID, REASON, new AbortController().signal);
    expect(data).toEqual({ reportId: ID, stillBanned: false });
    expect(calls.map((c) => [c.name, c.args])).toEqual([
      ['admin_lift_departed_ban', { p_report_id: ID, p_reason: REASON }],
    ]);
  });
});

describe('the reported photo (B59)', () => {
  const link = { url: 'https://api.test/p?token=a', expires_at: AT, cache_key: 'a/b.jpg' };
  const signal = () => new AbortController().signal;

  it('asks get-media-url by report id alone', async () => {
    const calls: unknown[] = [];
    const client = {
      functions: {
        invoke: (name: string, options: { body: unknown }) => {
          calls.push([name, options.body]);
          return Promise.resolve({ data: link, error: null });
        },
      },
    };
    const got = await adminGetReportPhoto(client, ID, signal());
    expect(got.data).toEqual({ url: link.url });
    expect(calls).toEqual([['get-media-url', { kind: 'report_photo', report_id: ID }]]);
  });

  it('reads the function’s refusal as its code', async () => {
    const client = {
      functions: {
        invoke: () =>
          Promise.resolve({
            data: null,
            error: new Error('non-2xx'),
            response: new Response(JSON.stringify({ code: 'invalid_state' }), { status: 409 }),
          }),
      },
    };
    const got = await adminGetReportPhoto(client, ID, signal());
    expect(got.error?.code).toBe('invalid_state');
  });

  it('removes the reported member’s photo, naming the report', async () => {
    const calls: unknown[] = [];
    const client = {
      rpc: (name: string, args: unknown) => ({
        abortSignal: () => {
          calls.push([name, args]);
          return Promise.resolve({ data: { action_id: ID }, error: null, status: 200 });
        },
      }),
    };
    const base = {
      memberId: ID,
      reportId: ID,
      reason: 'Not a photo of them.',
      clientRequestId: ID,
    };
    const got = await adminRemovePhoto(client, { ...base, userMessage: null }, signal());
    await adminRemovePhoto(client, { ...base, userMessage: 'Use your own face.' }, signal());
    expect(got.data).toEqual({ actionId: ID });
    const args = {
      p_kind: 'profile_photo',
      p_target_id: ID,
      p_reason: base.reason,
      p_report_ids: [ID],
      p_client_request_id: ID,
    };
    expect(calls).toEqual([
      ['admin_remove_content', args],
      ['admin_remove_content', { ...args, p_user_message: 'Use your own face.' }],
    ]);
  });
});
