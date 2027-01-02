// The own profile's data hooks (B26; 05 M15, M44, §7.2, §7.3, §7.4): useMyProfile() reads get_my_profile under
// the 10 s limit and aborts the read on unmount: loading, then ready with the profile exactly as
// @cousj/schemas parsed it (no role is ever read or passed on), or the error as an AppError, with retry().
// useSaveMyProfile() writes update_my_profile under the same limit: busy while it runs, a second tap ignored,
// the error as an AppError, and the saved profile handed to every mounted useMyProfile, so M15 shows the new
// faculty. A client that throws reads as `unknown`.
import { act, renderHook } from '@testing-library/react-native';
import type { MyProfileClient, UpdateMyProfileClient } from '@cousj/api-client';
import { PROFILE_TIMEOUT_MS, useMyProfile, useSaveMyProfile } from '../queries';

// The hooks are given their client: the app's own is never made here.
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => {
    throw new Error('no app client in this test');
  },
}));

// The fictitious persona U-ACC, as the migration builds the answer (20261128120000_b26_profile.sql).
const row = {
  id: '5b000000-0000-4000-8000-000000000002',
  first_name: 'Maya',
  last_name: 'Khoury',
  email: 'maya.khoury@net.demo.usj.test',
  verified: true,
  faculty: { code: 'FTEST', name: 'Faculty of Testing' },
  home_campus_id: 'a2800000-0000-4000-8000-000000000001',
  is_demo: false,
};

const profile = {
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

type Answer = { data: unknown; error: unknown; status: number };

/** Every fake's calls, answered after each test so no call is left waiting. */
const fakes: Call[][] = [];

interface Call {
  name: string;
  args: unknown;
  signal: AbortSignal;
  answer(value: Answer): void;
}

/**
 * A client whose calls wait for the test's answer. Like supabase-js, an aborted call resolves with status 0,
 * unless `deaf` is set: then it never answers at all.
 */
function fakeClient({ deaf = false } = {}) {
  const calls: Call[] = [];
  fakes.push(calls);
  const rpc = (name: string, args?: unknown) => ({
    abortSignal: (signal: AbortSignal) =>
      new Promise<Answer>((resolve) => {
        calls.push({ name, args, signal, answer: resolve });
        if (!deaf) {
          signal.addEventListener('abort', () =>
            resolve({ data: null, error: { message: 'AbortError' }, status: 0 }),
          );
        }
      }),
  });
  const client: MyProfileClient & UpdateMyProfileClient = { rpc };
  return { client, calls };
}

/** A client set to throw, as no supabase-js call does. */
const throwing: MyProfileClient & UpdateMyProfileClient = {
  rpc: () => {
    throw new Error('client failed');
  },
};

const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });

const serverError = (message: string, details: string): Answer => ({
  data: null,
  error: { message, details, hint: `errors.${message}`, code: 'P0001' },
  status: 400,
});

/** Runs a test's step inside act and settles the promises it started. */
async function inAct(step: () => unknown) {
  await act(async () => {
    step();
    await Promise.resolve();
  });
}

/** Settles the promises a test's answer started. */
async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

/** Settles a chain of promises, a few turns deep (a race and its finally). */
async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
  });
}

afterEach(async () => {
  jest.useRealTimers();
  await inAct(() => {
    for (const call of fakes.splice(0).flat()) call.answer(ok(row));
  });
});

describe('useMyProfile (M15, M44)', () => {
  it('is loading, then ready with the profile exactly as parsed, after one get_my_profile', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    expect(result.current.state).toEqual({ kind: 'loading' });
    expect(fake.calls.map((call) => call.name)).toEqual(['get_my_profile']);
    await inAct(() => fake.calls[0]?.answer(ok(row)));
    expect(result.current.state).toEqual({ kind: 'ready', profile });
    expect(fake.calls).toHaveLength(1);
  });

  it('never reads or passes on a role, even when the answer carries one (B26 Done-when)', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await inAct(() => fake.calls[0]?.answer(ok({ ...row, role: 'staff' })));
    expect(result.current.state).toEqual({ kind: 'ready', profile });
    const text = JSON.stringify(result.current.state);
    expect(text).not.toContain('role');
    expect(text).not.toContain('staff');
  });

  it('shows nothing for verified false and no faculty or campus: the values pass as parsed', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await inAct(() =>
      fake.calls[0]?.answer(ok({ ...row, verified: false, faculty: null, home_campus_id: null })),
    );
    expect(result.current.state).toEqual({
      kind: 'ready',
      profile: { ...profile, verified: false, faculty: null, homeCampusId: null },
    });
  });

  it('is the timeout error after 10 s of silence, and the read is aborted', async () => {
    jest.useFakeTimers();
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(PROFILE_TIMEOUT_MS - 1);
    });
    expect(result.current.state).toEqual({ kind: 'loading' });
    expect(fake.calls[0]?.signal.aborted).toBe(false);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'timeout', params: {} },
      retrying: false,
    });
    expect(fake.calls[0]?.signal.aborted).toBe(true);
  });

  it('keeps the 10 s limit even when the client never answers its abort', async () => {
    jest.useFakeTimers();
    const fake = fakeClient({ deaf: true });
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(PROFILE_TIMEOUT_MS);
    });
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'timeout', params: {} },
      retrying: false,
    });
  });

  it('aborts the read on unmount, which ends its 10 s wait at once', async () => {
    jest.useFakeTimers();
    const set = jest.spyOn(globalThis, 'setTimeout');
    const clear = jest.spyOn(globalThis, 'clearTimeout');
    try {
      const fake = fakeClient({ deaf: true });
      const { unmount } = await renderHook(() => useMyProfile(fake.client));
      const at = set.mock.calls.findIndex((call) => call[1] === PROFILE_TIMEOUT_MS);
      const limit: unknown = set.mock.results[at]?.value;
      expect(limit).toBeDefined();
      expect(clear).not.toHaveBeenCalledWith(limit);
      await unmount();
      await settle();
      expect(fake.calls[0]?.signal.aborted).toBe(true);
      expect(clear).toHaveBeenCalledWith(limit);
    } finally {
      set.mockRestore();
      clear.mockRestore();
    }
  });

  it("passes the server's account_inactive through as an AppError", async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await inAct(() =>
      fake.calls[0]?.answer(serverError('account_inactive', '{"reason":"deleting"}')),
    );
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'account_inactive', params: { reason: 'deleting' } },
      retrying: false,
    });
  });

  it('reads a malformed answer as unknown, keeping nothing the server sent', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await inAct(() => fake.calls[0]?.answer(ok({ ...row, email: 'not an e-mail' })));
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'unknown', params: {} },
      retrying: false,
    });
  });

  it('reads a client that throws as unknown', async () => {
    const { result } = await renderHook(() => useMyProfile(throwing));
    await flush();
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'unknown', params: {} },
      retrying: false,
    });
  });

  it('retry() keeps the error with retrying true, sends one read for two taps, then is ready', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await inAct(() => fake.calls[0]?.answer({ data: null, error: {}, status: 0 }));
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    });
    await inAct(() => {
      result.current.retry();
      result.current.retry();
    });
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'network', params: {} },
      retrying: true,
    });
    expect(fake.calls).toHaveLength(2);
    await inAct(() => fake.calls[1]?.answer(ok(row)));
    expect(result.current.state).toEqual({ kind: 'ready', profile });
  });

  it('a failed retry is the new error with retrying false', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useMyProfile(fake.client));
    await inAct(() => fake.calls[0]?.answer({ data: null, error: {}, status: 0 }));
    await inAct(() => result.current.retry());
    await inAct(() =>
      fake.calls[1]?.answer(serverError('account_inactive', '{"reason":"deleting"}')),
    );
    expect(result.current.state).toEqual({
      kind: 'error',
      error: { code: 'account_inactive', params: { reason: 'deleting' } },
      retrying: false,
    });
  });
});

describe('useSaveMyProfile (M44)', () => {
  const update = {
    facultyCode: 'FOTHER',
    homeCampusId: 'a2800000-0000-4000-8000-000000000002',
  };
  const saved = {
    ...row,
    faculty: { code: 'FOTHER', name: 'Other Faculty' },
    home_campus_id: 'a2800000-0000-4000-8000-000000000002',
  };
  const savedProfile = {
    ...profile,
    faculty: { code: 'FOTHER', name: 'Other Faculty' },
    homeCampusId: 'a2800000-0000-4000-8000-000000000002',
  };

  it('is idle, then busy while update_my_profile runs with both fields, then answers the saved profile', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    expect(result.current).toMatchObject({ busy: false, error: null });
    expect(fake.calls).toHaveLength(0);
    let answer: Promise<unknown> = Promise.resolve();
    await inAct(() => {
      answer = result.current.save(update);
    });
    expect(result.current.busy).toBe(true);
    expect(fake.calls.map(({ name, args }) => ({ name, args }))).toEqual([
      {
        name: 'update_my_profile',
        args: {
          p_faculty_code: 'FOTHER',
          p_home_campus_id: 'a2800000-0000-4000-8000-000000000002',
        },
      },
    ]);
    await inAct(() => fake.calls[0]?.answer(ok(saved)));
    await expect(answer).resolves.toEqual(savedProfile);
    expect(result.current).toMatchObject({ busy: false, error: null });
  });

  it('sends a null to clear the faculty (05 M44: None clears)', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    await inAct(() => {
      void result.current.save({ facultyCode: null, homeCampusId: null });
    });
    expect(fake.calls[0]?.args).toEqual({ p_faculty_code: null, p_home_campus_id: null });
  });

  it('a second tap while a save runs sends nothing and answers null', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    let first: Promise<unknown> = Promise.resolve();
    let second: Promise<unknown> = Promise.resolve();
    await inAct(() => {
      first = result.current.save(update);
      second = result.current.save(update);
    });
    await expect(second).resolves.toBeNull();
    expect(fake.calls).toHaveLength(1);
    await inAct(() => fake.calls[0]?.answer(ok(saved)));
    await expect(first).resolves.toEqual(savedProfile);
    expect(fake.calls).toHaveLength(1);
  });

  it('a tap after the save ended sends a new call', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    await inAct(() => {
      void result.current.save(update);
    });
    await inAct(() => fake.calls[0]?.answer(ok(saved)));
    await inAct(() => {
      void result.current.save(update);
    });
    expect(fake.calls).toHaveLength(2);
  });

  it("passes the server's invalid_input with its {field, rule} through as an AppError", async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    let answer: Promise<unknown> = Promise.resolve();
    await inAct(() => {
      answer = result.current.save(update);
    });
    await inAct(() =>
      fake.calls[0]?.answer(
        serverError('invalid_input', '{"field":"faculty_code","rule":"one_of"}'),
      ),
    );
    await expect(answer).resolves.toBeNull();
    expect(result.current).toMatchObject({
      busy: false,
      error: { code: 'invalid_input', params: { field: 'faculty_code', rule: 'one_of' } },
    });
  });

  it("passes the server's account_inactive through as an AppError", async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    await inAct(() => {
      void result.current.save(update);
    });
    await inAct(() =>
      fake.calls[0]?.answer(serverError('account_inactive', '{"reason":"suspended"}')),
    );
    expect(result.current).toMatchObject({
      busy: false,
      error: { code: 'account_inactive', params: { reason: 'suspended' } },
    });
  });

  it('a new save clears the last error while it runs', async () => {
    const fake = fakeClient();
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    await inAct(() => {
      void result.current.save(update);
    });
    await inAct(() =>
      fake.calls[0]?.answer(serverError('account_inactive', '{"reason":"suspended"}')),
    );
    await inAct(() => {
      void result.current.save(update);
    });
    expect(result.current).toMatchObject({ busy: true, error: null });
  });

  it('is the timeout error after 10 s of silence, and the call is aborted', async () => {
    jest.useFakeTimers();
    const fake = fakeClient({ deaf: true });
    const { result } = await renderHook(() => useSaveMyProfile(fake.client));
    let answer: Promise<unknown> = Promise.resolve();
    await inAct(() => {
      answer = result.current.save(update);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(PROFILE_TIMEOUT_MS - 1);
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });
    await expect(answer).resolves.toBeNull();
    expect(fake.calls[0]?.signal.aborted).toBe(true);
    expect(result.current).toMatchObject({
      busy: false,
      error: { code: 'timeout', params: {} },
    });
  });

  it('reads a client that throws as unknown', async () => {
    const { result } = await renderHook(() => useSaveMyProfile(throwing));
    let answer: Promise<unknown> = Promise.resolve();
    await inAct(() => {
      answer = result.current.save(update);
    });
    await flush();
    await expect(answer).resolves.toBeNull();
    expect(result.current).toMatchObject({ busy: false, error: { code: 'unknown', params: {} } });
  });

  it('hands the saved profile to a mounted useMyProfile, so M15 shows the new faculty', async () => {
    const reads = fakeClient();
    const writes = fakeClient();
    const tab = await renderHook(() => useMyProfile(reads.client));
    await inAct(() => reads.calls[0]?.answer(ok(row)));
    const edit = await renderHook(() => useSaveMyProfile(writes.client));
    await inAct(() => {
      void edit.result.current.save(update);
    });
    await inAct(() => writes.calls[0]?.answer(ok(saved)));
    expect(tab.result.current.state).toEqual({ kind: 'ready', profile: savedProfile });
    expect(reads.calls).toHaveLength(1);
  });

  it('a save keeps running when Edit profile closes, and its profile still reaches M15', async () => {
    const reads = fakeClient();
    const writes = fakeClient();
    const tab = await renderHook(() => useMyProfile(reads.client));
    await inAct(() => reads.calls[0]?.answer(ok(row)));
    const edit = await renderHook(() => useSaveMyProfile(writes.client));
    let answer: Promise<unknown> = Promise.resolve();
    await inAct(() => {
      answer = edit.result.current.save(update);
    });
    await edit.unmount();
    expect(writes.calls[0]?.signal.aborted).toBe(false);
    await inAct(() => writes.calls[0]?.answer(ok(saved)));
    await expect(answer).resolves.toEqual(savedProfile);
    expect(tab.result.current.state).toEqual({ kind: 'ready', profile: savedProfile });
  });

  it('a saved profile wins over a read still on its way, which is dropped', async () => {
    const reads = fakeClient();
    const writes = fakeClient();
    const tab = await renderHook(() => useMyProfile(reads.client));
    const edit = await renderHook(() => useSaveMyProfile(writes.client));
    await inAct(() => {
      void edit.result.current.save(update);
    });
    await inAct(() => writes.calls[0]?.answer(ok(saved)));
    await inAct(() => reads.calls[0]?.answer(ok(row)));
    expect(tab.result.current.state).toEqual({ kind: 'ready', profile: savedProfile });
  });

  it('a failed save leaves the profile as it was', async () => {
    const reads = fakeClient();
    const writes = fakeClient();
    const tab = await renderHook(() => useMyProfile(reads.client));
    await inAct(() => reads.calls[0]?.answer(ok(row)));
    const edit = await renderHook(() => useSaveMyProfile(writes.client));
    await inAct(() => {
      void edit.result.current.save(update);
    });
    await inAct(() =>
      writes.calls[0]?.answer(
        serverError('invalid_input', '{"field":"faculty_code","rule":"one_of"}'),
      ),
    );
    expect(tab.result.current.state).toEqual({ kind: 'ready', profile });
  });
});
