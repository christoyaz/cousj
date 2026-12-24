// The offline check (05 §4.1 S-OFF, B47): a request that never reached the server, confirmed by a probe 3 s
// later, means offline; any answer means online again; while offline the app probes by itself every 10 s,
// in the foreground only. No connectivity library: the app's own requests and AppState are the sources.
import {
  CONFIRM_AFTER_MS,
  RETRY_EVERY_MS,
  getConnection,
  healthProbe,
  resetConnection,
  startConnectionWatch,
  subscribeConnection,
  watchFetch,
} from './connection';

const API = 'https://api.example.test';

function appState() {
  let listener: (state: string) => void = () => undefined;
  const remove = jest.fn();
  return {
    addEventListener: (_type: 'change', next: (state: string) => void) => {
      listener = next;
      return { remove };
    },
    to: (state: string) => listener(state),
    remove,
  };
}

const answers = (status = 200) => jest.fn(() => Promise.resolve(new Response(null, { status })));
const fails = () =>
  jest.fn((): Promise<Response> => Promise.reject(new TypeError('Network request failed')));
const send = async (
  fetch: typeof globalThis.fetch,
  path = '/rest/v1/rpc/get_home',
  init?: RequestInit,
) => watchFetch(fetch)(`${API}${path}`, init);

const app = appState();
let probe: jest.Mock<Promise<boolean>, []>;
let watch: { remove(): void };

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-10-12T04:12:00Z') });
  probe = jest.fn(() => Promise.resolve(false));
  resetConnection();
  watch = startConnectionWatch({ probe, appState: app });
});
afterEach(() => {
  watch.remove();
  resetConnection();
  jest.useRealTimers();
});

async function goOffline() {
  await expect(send(fails())).rejects.toThrow('Network request failed');
  await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
}

describe('connection (05 §4.1 S-OFF)', () => {
  it('starts online', () => {
    expect(getConnection()).toEqual({ offline: false });
  });

  it('says offline only once the probe 3 s after a failed request fails too', async () => {
    const listener = jest.fn();
    const stop = subscribeConnection(listener);
    await expect(send(fails())).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS - 1);
    expect(getConnection().offline).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(getConnection().offline).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stays online after one dropped request when the probe gets through', async () => {
    probe.mockResolvedValue(true);
    await goOffline();
    expect(getConnection().offline).toBe(false);
  });

  it('stays online when another request is answered before the probe', async () => {
    await expect(send(fails())).rejects.toThrow();
    await send(answers());
    await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
    expect(getConnection().offline).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });

  // A weak network hangs instead of failing (Android sets no socket timeout), so the only end is the
  // caller's own time limit: the probe decides.
  it('confirms a call the caller gave up on with the probe: offline if that gets no answer', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(send(fails(), undefined, { signal: controller.signal })).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
    expect(getConnection().offline).toBe(true);
  });

  it('stays online when a call was given up on but the probe gets through', async () => {
    probe.mockResolvedValue(true);
    const controller = new AbortController();
    controller.abort();
    await expect(send(fails(), undefined, { signal: controller.signal })).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(getConnection().offline).toBe(false);
  });

  it('keeps the time of the last data the server sent', async () => {
    await send(answers());
    jest.setSystemTime(new Date('2026-10-12T04:30:00Z'));
    await send(answers(500));
    await send(answers(), '/auth/v1/token');
    await goOffline();
    expect(getConnection()).toEqual({
      offline: true,
      lastLoadedAt: Date.parse('2026-10-12T04:12:00Z'),
    });
  });

  it('counts an Edge Function answer as data too', async () => {
    await send(answers(), '/functions/v1/trip-quote');
    await goOffline();
    expect(getConnection().lastLoadedAt).toBeDefined();
  });

  it('comes back by itself: any answer, even an error status, ends it', async () => {
    await goOffline();
    await send(answers(503));
    expect(getConnection().offline).toBe(false);
  });

  it('probes every 10 s while offline, and stops once one gets through', async () => {
    await goOffline();
    probe.mockClear();
    await jest.advanceTimersByTimeAsync(RETRY_EVERY_MS);
    expect(probe).toHaveBeenCalledTimes(1);
    probe.mockResolvedValue(true);
    await jest.advanceTimersByTimeAsync(RETRY_EVERY_MS);
    expect(getConnection().offline).toBe(false);
    await jest.advanceTimersByTimeAsync(RETRY_EVERY_MS * 3);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('does not probe in the background, and checks at once when the app is in front again', async () => {
    await goOffline();
    app.to('background');
    probe.mockClear();
    await jest.advanceTimersByTimeAsync(RETRY_EVERY_MS * 3);
    expect(probe).not.toHaveBeenCalled();
    probe.mockResolvedValue(true);
    app.to('active');
    await jest.advanceTimersByTimeAsync(0);
    expect(getConnection().offline).toBe(false);
  });

  it('notices on returning to the front that the network has gone, with no request made', async () => {
    app.to('active');
    await jest.advanceTimersByTimeAsync(CONFIRM_AFTER_MS);
    expect(getConnection().offline).toBe(true);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('remove() stops listening and every timer', async () => {
    await goOffline();
    watch.remove();
    expect(app.remove).toHaveBeenCalled();
    probe.mockClear();
    await jest.advanceTimersByTimeAsync(RETRY_EVERY_MS * 2);
    expect(probe).not.toHaveBeenCalled();
  });
});

describe('healthProbe', () => {
  it("asks Auth's health with the publishable key; any answer is reachable", async () => {
    const fetch = answers(401);
    await expect(healthProbe(API, 'sb_publishable_test', fetch)()).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      `${API}/auth/v1/health`,
      expect.objectContaining({ headers: { apikey: 'sb_publishable_test' } }),
    );
  });

  it('is false when the request fails, or gets no answer within 5 s', async () => {
    await expect(healthProbe(API, 'k', fails())()).resolves.toBe(false);
    const hangs: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    const answer = healthProbe(API, 'k', hangs)();
    await jest.advanceTimersByTimeAsync(5_000);
    await expect(answer).resolves.toBe(false);
  });
});
