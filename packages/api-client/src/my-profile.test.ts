// The member's own profile (B26; 05 M15, M44; 09 §2.6: every answer is parsed with @cousj/schemas before the
// app sees it): get_my_profile() reads it and update_my_profile(p_faculty_code, p_home_campus_id) sets or clears
// the optional faculty and home campus, then answers with the same profile. Each is one call under the caller's
// abort signal and settles as first-run-reads.ts's reads do: the server's parsed error (03 §1.3), a fault on the
// way (`timeout`, `network`, `edge_blocked`), or the `unknown` error on a malformed answer, which keeps nothing
// the server sent.
import { describe, expect, it } from 'vitest';
import {
  createClient,
  getMyProfile,
  updateMyProfile,
  type Database,
  type MyProfileClient,
  type UpdateMyProfileClient,
} from '../index.ts';

// The fictitious persona U-ACC, as the migration builds the answer (20261128120000_b26_profile.sql).
const profile = {
  id: '5b000000-0000-4000-8000-000000000002',
  first_name: 'Maya',
  last_name: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  home_campus_id: 'a2800000-0000-4000-8000-000000000001',
  is_demo: false,
};

const parsed = {
  id: '5b000000-0000-4000-8000-000000000002',
  firstName: 'Maya',
  lastName: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  homeCampusId: 'a2800000-0000-4000-8000-000000000001',
  isDemo: false,
  hasPhoto: false,
};

type Answer = () => Promise<{ data: unknown; error: unknown; status: number }>;

function rpcClient(answer: Answer) {
  const calls: { name: string; args: unknown; signal: AbortSignal }[] = [];
  const call = (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) => {
      calls.push({ name, args, signal });
      return answer();
    },
  });
  const client: MyProfileClient & UpdateMyProfileClient = { rpc: call };
  return { client, calls };
}

const ok =
  (data: unknown): Answer =>
  () =>
    Promise.resolve({ data, error: null, status: 200 });
const failed =
  (error: unknown, status: number): Answer =>
  () =>
    Promise.resolve({ data: null, error, status });
const unknownError = { code: 'unknown', params: {}, hint: null };

describe('getMyProfile', () => {
  it('calls get_my_profile() once, with no argument and the caller signal, and parses the answer', async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok(profile));
    expect(await getMyProfile(client, controller.signal)).toEqual({ data: parsed, error: null });
    expect(calls).toEqual([{ name: 'get_my_profile', args: undefined, signal: controller.signal }]);
  });

  it('is timeout when the caller aborted the call (no answer, status 0)', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(
      await getMyProfile(rpcClient(failed({ message: 'AbortError' }, 0)).client, controller.signal),
    ).toEqual({ data: null, error: { code: 'timeout', params: {}, hint: null, status: 0 } });
  });

  it("returns the server's account_inactive for a member being deleted", async () => {
    const error = {
      code: 'PT403',
      message: 'account_inactive',
      details: '{"reason":"deleting"}',
      hint: 'errors.account_inactive',
    };
    expect(
      await getMyProfile(rpcClient(failed(error, 403)).client, new AbortController().signal),
    ).toEqual({
      data: null,
      error: {
        code: 'account_inactive',
        params: { reason: 'deleting' },
        hint: 'errors.account_inactive',
      },
    });
  });

  it('returns the unknown error on a malformed answer, and keeps nothing the server sent', async () => {
    const signal = new AbortController().signal;
    for (const data of [
      null,
      [],
      'profile',
      { ...profile, verified: 'true' },
      { ...profile, id: 'x' },
    ]) {
      const result = await getMyProfile(rpcClient(ok(data)).client, signal);
      expect(result).toEqual({ data: null, error: unknownError });
      expect(JSON.stringify(result)).not.toContain('maya');
    }
  });
});

describe('updateMyProfile', () => {
  it('sends both fields as p_faculty_code and p_home_campus_id, and parses the profile it answers', async () => {
    const controller = new AbortController();
    const { client, calls } = rpcClient(ok(profile));
    const result = await updateMyProfile(
      client,
      { facultyCode: 'FTEST', homeCampusId: 'a2800000-0000-4000-8000-000000000001' },
      controller.signal,
    );
    expect(result).toEqual({ data: parsed, error: null });
    expect(calls).toEqual([
      {
        name: 'update_my_profile',
        args: { p_faculty_code: 'FTEST', p_home_campus_id: 'a2800000-0000-4000-8000-000000000001' },
        signal: controller.signal,
      },
    ]);
  });

  it('sends a null to clear a field, and never leaves one out', async () => {
    const { client, calls } = rpcClient(ok({ ...profile, faculty: null, home_campus_id: null }));
    const result = await updateMyProfile(
      client,
      { facultyCode: null, homeCampusId: null },
      new AbortController().signal,
    );
    expect(result.data?.faculty).toBeNull();
    expect(result.data?.homeCampusId).toBeNull();
    expect(calls[0]?.args).toEqual({ p_faculty_code: null, p_home_campus_id: null });
    expect(Object.keys(calls[0]?.args ?? {}).sort()).toEqual([
      'p_faculty_code',
      'p_home_campus_id',
    ]);
  });

  it('returns invalid_input with its detail {field, rule} for a closed or unknown faculty', async () => {
    const error = {
      code: 'PT400',
      message: 'invalid_input',
      details: '{"field":"faculty_code","rule":"one_of"}',
      hint: 'errors.invalid_input',
    };
    expect(
      await updateMyProfile(
        rpcClient(failed(error, 400)).client,
        { facultyCode: 'GONE', homeCampusId: null },
        new AbortController().signal,
      ),
    ).toEqual({
      data: null,
      error: {
        code: 'invalid_input',
        params: { field: 'faculty_code', rule: 'one_of' },
        hint: 'errors.invalid_input',
      },
    });
  });

  it("returns the server's account_inactive for a suspended member", async () => {
    const error = {
      code: 'PT403',
      message: 'account_inactive',
      details: '{"reason":"suspended"}',
      hint: 'errors.account_inactive',
    };
    const result = await updateMyProfile(
      rpcClient(failed(error, 403)).client,
      { facultyCode: 'FTEST', homeCampusId: null },
      new AbortController().signal,
    );
    expect(result.error).toEqual({
      code: 'account_inactive',
      params: { reason: 'suspended' },
      hint: 'errors.account_inactive',
    });
  });

  it('is timeout when the caller aborted the call', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(
      await updateMyProfile(
        rpcClient(failed({ message: 'AbortError' }, 0)).client,
        { facultyCode: 'FTEST', homeCampusId: null },
        controller.signal,
      ),
    ).toEqual({ data: null, error: { code: 'timeout', params: {}, hint: null, status: 0 } });
  });

  it('returns the unknown error on a malformed answer, and an error wins beside a good answer', async () => {
    const signal = new AbortController().signal;
    const fields = { facultyCode: 'FTEST', homeCampusId: null };
    const malformed = await updateMyProfile(
      rpcClient(ok({ ...profile, email: null })).client,
      fields,
      signal,
    );
    expect(malformed).toEqual({ data: null, error: unknownError });
    expect(JSON.stringify(malformed)).not.toContain('Khoury');
    const both = await updateMyProfile(
      rpcClient(() =>
        Promise.resolve({
          data: profile,
          error: { code: 'PGRST301', message: 'JWT expired' },
          status: 401,
        }),
      ).client,
      fields,
      signal,
    );
    expect(both).toEqual({ data: null, error: unknownError });
  });
});

describe('the typed client', () => {
  it('fits both calls as it is (checked by tsc)', () => {
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const reader: MyProfileClient = client;
    const writer: UpdateMyProfileClient = client;
    expect(reader).toBe(client);
    expect(writer).toBe(client);
  });

  it('POSTs update_my_profile with both fields in the body, a null kept as null', async () => {
    const requests: { url: string; method: string | undefined; body: unknown }[] = [];
    const fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = input instanceof Request ? input.url : String(input);
      requests.push({
        url,
        method: init?.method,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body,
      });
      return Promise.resolve(
        new Response(JSON.stringify(profile), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    };
    const client = createClient<Database>('http://127.0.0.1:54321', 'publishable-key-placeholder', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    const result = await updateMyProfile(
      client,
      { facultyCode: null, homeCampusId: 'a2800000-0000-4000-8000-000000000001' },
      new AbortController().signal,
    );
    expect(result).toEqual({ data: parsed, error: null });
    expect(requests).toEqual([
      {
        url: 'http://127.0.0.1:54321/rest/v1/rpc/update_my_profile',
        method: 'POST',
        body: { p_faculty_code: null, p_home_campus_id: 'a2800000-0000-4000-8000-000000000001' },
      },
    ]);
  });
});
