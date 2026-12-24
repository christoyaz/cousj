// B38a client part 1 (04 §5.2 to §5.4, §5.7; 08 L-1, L-2): the driver's sharing task, with the two native
// modules and the channel mocked. Nothing here proves device behaviour: a phone session checks that later.
import type { LiveChannel } from '@cousj/api-client';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import {
  LIVE_TASK,
  activeLiveSessionId,
  onLiveEnded,
  startLiveSharing,
  stopLiveSharing,
  switchLiveTopic,
  type LiveTaskPorts,
} from '../live-task';

jest.mock('expo-task-manager', () => ({ defineTask: jest.fn() }));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  startLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
  stopLocationUpdatesAsync: jest.fn(() => Promise.resolve()),
  hasStartedLocationUpdatesAsync: jest.fn(),
  watchPositionAsync: jest.fn(),
}));
// the task executor is registered while the module loads: take it before any mock is cleared
const executor = (TaskManager.defineTask as jest.Mock).mock.calls[0] as [
  string,
  (body: { data: unknown; error: unknown }) => Promise<void>,
];
const loc = Location as jest.Mocked<typeof Location>;

const SESSION = 'a3a00000-0000-4000-8000-000000000001';
const SESSION_2 = 'a3a00000-0000-4000-8000-000000000002';
const session = (id = SESSION) => ({ sessionId: id, topic: `live:${id}` });

let now = 0;
const sent: unknown[] = [];
interface MockChannel extends LiveChannel {
  closed: boolean;
  failing: boolean;
}
function channel(): MockChannel {
  const c: MockChannel = {
    closed: false,
    failing: false,
    send: (payload: unknown) => {
      if (c.failing) {
        c.failing = false;
        return Promise.reject(new Error('live_send_failed'));
      }
      sent.push(payload);
      return Promise.resolve();
    },
    close: () => {
      c.closed = true;
      return Promise.resolve();
    },
  };
  return c;
}
let opened: Array<{ topic: string; channel: MockChannel }> = [];
function nth(index: number): { topic: string; channel: MockChannel } {
  const found = opened[index];
  if (found === undefined) throw new Error(`channel ${index} was never opened`);
  return found;
}
const ports = (): LiveTaskPorts => ({
  openChannel: jest.fn((topic: string) => {
    const c = channel();
    opened.push({ topic, channel: c });
    return Promise.resolve(c);
  }),
  eta: () => ({ stops: [], src: 'model' }),
  copy: () => ({ title: 'T', body: 'B' }),
});
const coords = { heading: 90, altitude: 5, altitudeAccuracy: 1, speed: 9, longitude: 35.5 };
const fixAt = (lat: number, accuracy = 10, timestamp = now) => ({
  coords: { ...coords, latitude: lat, accuracy },
  timestamp,
});
const deliver = (...locations: unknown[]) => executor[1]({ data: { locations }, error: null });

beforeEach(async () => {
  jest.clearAllMocks();
  await stopLiveSharing();
  sent.length = 0;
  opened = [];
  now = 0;
  // the task passes the device clock to the throttle (04 §5.4): `now` is that clock here
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  loc.hasStartedLocationUpdatesAsync.mockResolvedValue(false);
  jest.replaceProperty(Platform, 'OS', 'android');
});

describe('the task', () => {
  it('starts on Android with 04 §5.3 options and a foreground service, and with no background call', async () => {
    await startLiveSharing(session(), ports());
    expect(loc.startLocationUpdatesAsync).toHaveBeenCalledTimes(1);
    expect(loc.startLocationUpdatesAsync).toHaveBeenCalledWith(LIVE_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 10_000,
      distanceInterval: 0,
      foregroundService: {
        notificationTitle: 'T',
        notificationBody: 'B',
        killServiceOnDestroy: true,
      },
    });
  });

  it('joins the topic before it starts the updates, and starts nothing when the join fails', async () => {
    const failing = ports();
    (failing.openChannel as jest.Mock).mockRejectedValueOnce(new Error('live_join_failed'));
    await expect(startLiveSharing(session(), failing)).rejects.toThrow('live_join_failed');
    expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  it('refuses a topic that is not the live: topic of the session', async () => {
    await expect(
      startLiveSharing({ sessionId: SESSION, topic: `live:${SESSION_2}` }, ports()),
    ).rejects.toThrow('live_topic_invalid');
    expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  it('refuses a session id that is not a uuid, even with a matching topic', async () => {
    await expect(startLiveSharing({ sessionId: 'x', topic: 'live:x' }, ports())).rejects.toThrow(
      'live_topic_invalid',
    );
  });

  it('keeps the topic it checked, whatever the caller does to its object later', async () => {
    const p = ports();
    const mine = session();
    await startLiveSharing(mine, p);
    nth(0).channel.failing = true;
    await deliver(fixAt(33.9)); // the send fails: the next fix rejoins
    mine.topic = `live:${SESSION_2}`;
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    expect(nth(1).topic).toBe(`live:${SESSION}`);
  });

  it('never registers the task twice with partial options', async () => {
    loc.hasStartedLocationUpdatesAsync.mockResolvedValue(true);
    await startLiveSharing(session(), ports());
    expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
  });

  it('sends a fix as a pos message, starting and without coordinates inside the start zone', async () => {
    await startLiveSharing(session(), ports());
    await deliver(fixAt(33.9));
    expect(sent).toEqual([
      { v: 2, seq: 1, ts: 0, status: 'starting', eta: { stops: [], src: 'model' } },
    ]);
  });

  it('passes the device clock: a day-old cached fix, delivered first, never starts the start zone', async () => {
    now = 90_000_000;
    await startLiveSharing(session(), ports());
    await deliver(fixAt(33.9, 10, now - 86_400_000)); // cached from yesterday, at the home of an earlier trip
    expect(sent).toEqual([]);
    // the first fresh fix is where sharing begins: still inside its own zone, so no coordinates go out
    await deliver(fixAt(34.5, 10, now));
    expect(sent).toEqual([
      { v: 2, seq: 1, ts: now, status: 'starting', eta: { stops: [], src: 'model' } },
    ]);
    now += 31_000;
    await deliver(fixAt(34.5, 10, now)); // had the old fix been the origin, this one would be "moving"
    expect(sent[1]).toMatchObject({ status: 'starting' });
  });

  it('sends moving positions, rounded, with no speed or altitude, and counts seq up', async () => {
    await startLiveSharing(session(), ports());
    await deliver(fixAt(33.9));
    now = 31_000;
    await deliver(fixAt(33.9123456, 12, now));
    expect(sent[1]).toEqual({
      v: 2,
      seq: 2,
      ts: 31_000,
      status: 'moving',
      lat: 33.9123,
      lng: 35.5,
      acc: 20,
      hdg: 90,
      eta: { stops: [], src: 'model' },
    });
  });

  it('answers a batched delivery in order, honouring the throttle for each fix', async () => {
    await startLiveSharing(session(), ports());
    await deliver(fixAt(33.9, 10, 0), fixAt(33.9001, 10, 1000), fixAt(33.91, 10, 6000));
    expect(sent).toHaveLength(2); // the first, then the third (the second is within 5 s)
  });

  it('ignores a delivery with an error or no locations, and sends nothing', async () => {
    await startLiveSharing(session(), ports());
    await executor[1]({ data: {}, error: { code: 1, message: 'x' } });
    await executor[1]({ data: { locations: [] }, error: null });
    expect(sent).toEqual([]);
  });

  it('stops the updates when an error delivery arrives with no active session', async () => {
    loc.hasStartedLocationUpdatesAsync.mockResolvedValue(true);
    await executor[1]({ data: undefined, error: { code: 1, message: 'x' } });
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(LIVE_TASK);
  });

  it('stops the updates when a delivery arrives with no active session (a task outliving the app)', async () => {
    loc.hasStartedLocationUpdatesAsync.mockResolvedValue(true);
    await deliver(fixAt(33.9));
    expect(sent).toEqual([]);
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(LIVE_TASK);
  });

  it('reopens the channel after a failed send, on the next fix that is due', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    nth(0).channel.failing = true;
    await deliver(fixAt(33.9)); // the send fails, nothing thrown
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    expect(p.openChannel).toHaveBeenCalledTimes(2);
    expect(nth(0).channel.closed).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('writes no log line and keeps no coordinate when a send fails', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
    await startLiveSharing(session(), ports());
    nth(0).channel.failing = true;
    await deliver(fixAt(33.9));
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    spies.forEach((spy) => spy.mockRestore());
  });
});

describe('on iOS, a foreground watch (no background mode, so no task)', () => {
  it('watches while the app is in front, feeds the same throttle, and removes the watch on stop', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const remove = jest.fn();
    let onFix: (location: unknown) => void = () => undefined;
    loc.watchPositionAsync.mockImplementation((_options, callback) => {
      onFix = callback as (location: unknown) => void;
      return Promise.resolve({ remove });
    });
    await startLiveSharing(session(), ports());
    expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
    onFix(fixAt(33.9));
    await new Promise((resolve) => setImmediate(resolve));
    expect(sent).toHaveLength(1);
    await stopLiveSharing();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe('races and failures', () => {
  const gate = () => {
    let open: () => void = () => undefined;
    const wait = new Promise<void>((resolve) => (open = resolve));
    return { wait, open };
  };
  const holdNextJoin = (p: LiveTaskPorts, g: ReturnType<typeof gate>) =>
    (p.openChannel as jest.Mock).mockImplementationOnce(async (topic: string) => {
      await g.wait;
      const c = channel();
      opened.push({ topic, channel: c });
      return c;
    });

  it('a stop while the start joins wins: nothing starts and the channel is closed', async () => {
    const g = gate();
    const p = ports();
    holdNextJoin(p, g);
    const starting = startLiveSharing(session(), p);
    await new Promise((resolve) => setImmediate(resolve));
    await stopLiveSharing();
    g.open();
    await starting;
    expect(loc.startLocationUpdatesAsync).not.toHaveBeenCalled();
    expect(nth(0).channel.closed).toBe(true);
  });

  it('a stop while the updates start stops them again', async () => {
    const g = gate();
    loc.startLocationUpdatesAsync.mockImplementationOnce(() => g.wait);
    const starting = startLiveSharing(session(), ports());
    await new Promise((resolve) => setImmediate(resolve));
    loc.hasStartedLocationUpdatesAsync.mockResolvedValue(true);
    await stopLiveSharing();
    loc.stopLocationUpdatesAsync.mockClear();
    g.open();
    await starting;
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(LIVE_TASK);
  });

  it('a stop while a rejoin joins closes the rejoined channel and sends nothing', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    nth(0).channel.failing = true;
    await deliver(fixAt(33.9)); // the send fails: the channel is dropped
    const g = gate();
    holdNextJoin(p, g);
    now = 31_000;
    const pending = deliver(fixAt(33.91, 10, now));
    await new Promise((resolve) => setImmediate(resolve));
    await stopLiveSharing();
    g.open();
    await pending;
    expect(nth(1).channel.closed).toBe(true);
    expect(sent).toEqual([]);
  });

  it('a send that fails after a switch closes its own channel, not the new one', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    const first = nth(0).channel;
    const g = gate();
    first.send = async () => {
      await g.wait;
      throw new Error('live_send_failed');
    };
    const pending = deliver(fixAt(33.9));
    await new Promise((resolve) => setImmediate(resolve));
    await switchLiveTopic(session(SESSION_2));
    g.open();
    await pending;
    expect(nth(1).channel.closed).toBe(false);
    now = 31_000;
    await deliver(fixAt(33.91, 10, now)); // goes out on the new channel, with no third join
    expect(p.openChannel).toHaveBeenCalledTimes(2);
    expect(sent).toHaveLength(1);
  });

  it('a stop while a switch joins closes the switch channel: nothing stays joined', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    const g = gate();
    holdNextJoin(p, g);
    const switching = switchLiveTopic(session(SESSION_2));
    await new Promise((resolve) => setImmediate(resolve));
    await stopLiveSharing();
    g.open();
    await switching;
    expect(nth(1).channel.closed).toBe(true);
  });

  it('of two overlapping switches the last call wins, whichever join ends first', async () => {
    const SESSION_3 = 'a3a00000-0000-4000-8000-000000000003';
    const p = ports();
    await startLiveSharing(session(), p);
    const slow = gate();
    holdNextJoin(p, slow);
    const first = switchLiveTopic(session(SESSION_2)); // slow
    await new Promise((resolve) => setImmediate(resolve));
    await switchLiveTopic(session(SESSION_3)); // fast, called last
    slow.open();
    await first;
    const open = opened.filter((o) => !o.channel.closed).map((o) => o.topic);
    expect(open).toEqual([`live:${SESSION_3}`]);
    await deliver(fixAt(33.9));
    expect(sent).toHaveLength(1); // goes out on the surviving channel
  });

  it('a rejoin that ends after a switch closes itself and leaves the new channel in place', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    nth(0).channel.failing = true;
    await deliver(fixAt(33.9)); // the send fails: that channel is dropped
    const g = gate();
    holdNextJoin(p, g);
    now = 31_000;
    const pending = deliver(fixAt(33.91, 10, now)); // rejoins on the old topic, slowly
    await new Promise((resolve) => setImmediate(resolve));
    await switchLiveTopic(session(SESSION_2));
    g.open();
    await pending;
    expect(nth(2).channel.closed).toBe(true);
    expect(nth(1).channel.closed).toBe(false);
    expect(sent).toEqual([]); // nothing went out on the old topic
  });

  it('a start that fails after a switch leaves the switched channel too', async () => {
    const g = gate();
    loc.startLocationUpdatesAsync.mockImplementationOnce(async () => {
      await g.wait;
      throw new Error('start_failed');
    });
    const starting = startLiveSharing(session(), ports());
    await new Promise((resolve) => setImmediate(resolve));
    await switchLiveTopic(session(SESSION_2));
    g.open();
    await expect(starting).rejects.toThrow('start_failed');
    expect(opened.map((o) => o.channel.closed)).toEqual([true, true]);
  });

  it('tells the estimator of each fix it sends, and whether the car left the start zone', async () => {
    const p = ports();
    p.observe = jest.fn();
    await startLiveSharing(session(), p);
    await deliver(fixAt(33.9));
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    const observe = p.observe as jest.Mock<void, Parameters<NonNullable<LiveTaskPorts['observe']>>>;
    expect(observe.mock.calls.map(([id, fix, moving]) => [id, fix.latitude, moving])).toEqual([
      [SESSION, 33.9, false],
      [SESSION, 33.91, true],
    ]);
  });

  it('stops the estimator at once when sharing stops, before the channel closes', async () => {
    const p = ports();
    p.stop = jest.fn();
    await startLiveSharing(session(), p);
    const stopping = stopLiveSharing();
    expect(p.stop).toHaveBeenCalledTimes(1);
    await stopping;
  });

  it('a throwing eta loses one message, not the rest of the session', async () => {
    const p = ports();
    p.eta = jest.fn(() => {
      throw new Error('eta_failed');
    });
    await startLiveSharing(session(), p);
    await deliver(fixAt(33.9));
    p.eta = () => ({ stops: [], src: 'model' });
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    expect(sent).toHaveLength(1);
  });

  it('asks for a fresh token at most once a minute while sending, and survives its failure', async () => {
    const refreshAuth = jest.fn(() => Promise.reject(new Error('auth_failed')));
    await startLiveSharing(session(), { ...ports(), refreshAuth });
    await deliver(fixAt(33.9));
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    now = 61_000;
    await deliver(fixAt(33.92, 10, now));
    expect(refreshAuth).toHaveBeenCalledTimes(2);
    expect(sent).toHaveLength(3);
  });

  it('a second start while the first still starts the updates keeps the updates running', async () => {
    let started = false;
    loc.hasStartedLocationUpdatesAsync.mockImplementation(() => Promise.resolve(started));
    loc.stopLocationUpdatesAsync.mockImplementation(() => {
      started = false;
      return Promise.resolve();
    });
    const g = gate();
    loc.startLocationUpdatesAsync.mockImplementationOnce(async () => {
      await g.wait;
      started = true;
    });
    loc.startLocationUpdatesAsync.mockImplementationOnce(() => {
      started = true;
      return Promise.resolve();
    });
    const first = startLiveSharing(session(), ports());
    await new Promise((resolve) => setImmediate(resolve));
    await startLiveSharing(session(SESSION_2), ports()); // a double tap, or a retry
    g.open();
    await first;
    expect(started).toBe(true);
    await deliver(fixAt(33.9));
    expect(sent).toHaveLength(1); // the second start's session is the live one
  });

  it('a fix queued before a stop is dropped after it: no token call, no send', async () => {
    const refreshAuth = jest.fn(() => Promise.resolve());
    await startLiveSharing(session(), { ...ports(), refreshAuth });
    const g = gate();
    const ch = nth(0).channel;
    let calls = 0;
    ch.send = async (payload: unknown) => {
      calls += 1;
      await g.wait;
      sent.push(payload);
    };
    const pending = deliver(fixAt(33.9, 10, 0), fixAt(33.91, 10, 6000));
    await new Promise((resolve) => setImmediate(resolve));
    await stopLiveSharing();
    g.open();
    await pending;
    expect(calls).toBe(1); // the first was already on its way; the second never reached the channel
    expect(refreshAuth).toHaveBeenCalledTimes(1);
  });

  it('a stop while the token is renewed ends the send there: nothing goes out', async () => {
    const g = gate();
    const refreshAuth = jest.fn(() => g.wait);
    await startLiveSharing(session(), { ...ports(), refreshAuth });
    const pending = deliver(fixAt(33.9));
    await new Promise((resolve) => setImmediate(resolve));
    await stopLiveSharing();
    g.open();
    await pending;
    expect(sent).toEqual([]);
  });

  it('asks for a fresh token again when the clock went back', async () => {
    const refreshAuth = jest.fn(() => Promise.resolve());
    await startLiveSharing(session(), { ...ports(), refreshAuth });
    now = 100_000;
    await deliver(fixAt(33.9, 10, now));
    now = 30_000; // the device clock was set back
    await deliver(fixAt(33.91, 10, now));
    expect(refreshAuth).toHaveBeenCalledTimes(2);
  });
});

describe('stop and switch', () => {
  it('stop ends the updates and leaves the channel, and is safe to call twice', async () => {
    loc.hasStartedLocationUpdatesAsync.mockResolvedValue(true);
    await startLiveSharing(session(), ports());
    await stopLiveSharing();
    await stopLiveSharing();
    expect(loc.stopLocationUpdatesAsync).toHaveBeenCalledWith(LIVE_TASK);
    expect(nth(0).channel.closed).toBe(true);
    await deliver(fixAt(33.9));
    expect(sent).toEqual([]);
  });

  it('switchLiveTopic moves to the new topic and keeps the task and its start zone (roster_changed)', async () => {
    await startLiveSharing(session(), ports());
    await deliver(fixAt(33.9));
    await switchLiveTopic(session(SESSION_2));
    expect(opened).toHaveLength(2);
    expect(nth(1).topic).toBe(`live:${SESSION_2}`);
    expect(nth(0).channel.closed).toBe(true);
    expect(loc.startLocationUpdatesAsync).toHaveBeenCalledTimes(1);
    now = 31_000;
    await deliver(fixAt(33.9002, 10, now)); // still inside the zone of the first start
    expect(sent.at(-1)).toMatchObject({ status: 'starting', seq: 2 });
  });

  it('a switch to the session already in use does nothing and does not hang', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    await switchLiveTopic(session(SESSION));
    expect(opened).toHaveLength(1);
    expect(nth(0).channel.closed).toBe(false);
    await deliver(fixAt(33.9));
    expect(sent).toHaveLength(1);
  });

  it('switchLiveTopic with nothing shared rejects and opens nothing', async () => {
    await expect(switchLiveTopic(session(SESSION_2))).rejects.toThrow('live_not_active');
    expect(opened).toHaveLength(0);
  });

  it('switchLiveTopic refuses a bad session and keeps the current channel', async () => {
    await startLiveSharing(session(), ports());
    await expect(
      switchLiveTopic({ sessionId: SESSION_2, topic: `live:${SESSION}` }),
    ).rejects.toThrow('live_topic_invalid');
    await expect(switchLiveTopic({ sessionId: 'x', topic: 'live:x' })).rejects.toThrow(
      'live_topic_invalid',
    );
    expect(opened).toHaveLength(1);
    expect(nth(0).channel.closed).toBe(false);
  });

  it('a switch whose join fails rejects and keeps sending on the current channel', async () => {
    const p = ports();
    await startLiveSharing(session(), p);
    (p.openChannel as jest.Mock).mockRejectedValueOnce(new Error('live_join_failed'));
    await expect(switchLiveTopic(session(SESSION_2))).rejects.toThrow('live_join_failed');
    expect(nth(0).channel.closed).toBe(false);
    await deliver(fixAt(33.9));
    expect(sent).toHaveLength(1);
  });

  it('keeps the topic it checked, whatever the caller does to its object later', async () => {
    await startLiveSharing(session(), ports());
    const next = session(SESSION_2);
    await switchLiveTopic(next);
    nth(1).channel.failing = true;
    await deliver(fixAt(33.9)); // the send fails: the next fix rejoins on the switched topic
    next.topic = `live:${SESSION}`;
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    expect(nth(2).topic).toBe(`live:${SESSION_2}`);
  });

  it('tells which session it shares on: none idle, the started one, the switched one, none after a stop', async () => {
    expect(activeLiveSessionId()).toBeUndefined();
    await startLiveSharing(session(), ports());
    expect(activeLiveSessionId()).toBe(SESSION);
    await switchLiveTopic(session(SESSION_2));
    expect(activeLiveSessionId()).toBe(SESSION_2);
    await stopLiveSharing();
    expect(activeLiveSessionId()).toBeUndefined();
  });
});

describe('live.ended on the session topic', () => {
  /** Ports whose channels keep the handler the task hands to openChannel, so a test can fire it. */
  function listening() {
    const channels: MockChannel[] = [];
    const handlers: Array<{
      topic: string;
      onEnded: ((e: { sessionId: string }) => void) | undefined;
    }> = [];
    const p: LiveTaskPorts = {
      ...ports(),
      openChannel: jest.fn((topic: string, onEnded?: (e: { sessionId: string }) => void) => {
        handlers.push({ topic, onEnded });
        const c = channel();
        channels.push(c);
        return Promise.resolve(c);
      }),
    };
    return { p, handlers, channels };
  }

  it('hands the task listener to every channel it joins: the first, a switch, and a later one', async () => {
    const { p, handlers } = listening();
    await startLiveSharing(session(), p);
    await switchLiveTopic(session(SESSION_2));
    expect(handlers.map((h) => h.topic)).toEqual([`live:${SESSION}`, `live:${SESSION_2}`]);
    expect(handlers.every((h) => typeof h.onEnded === 'function')).toBe(true);
  });

  it('tells each registered listener which session ended, until it is taken back', async () => {
    const { p, handlers } = listening();
    await startLiveSharing(session(), p);
    const heard: string[] = [];
    const off = onLiveEnded((id) => heard.push(id));
    handlers[0]?.onEnded?.({ sessionId: SESSION });
    expect(heard).toEqual([SESSION]);
    off();
    handlers[0]?.onEnded?.({ sessionId: SESSION });
    expect(heard).toEqual([SESSION]);
  });

  it('gives the task listener to the channel a send reopens after a failed one', async () => {
    const { p, handlers, channels } = listening();
    await startLiveSharing(session(), p);
    expect(handlers).toHaveLength(1);
    const heard: string[] = [];
    const off = onLiveEnded((id) => heard.push(id));
    // the first channel's send fails, so the task drops it; the next due fix joins a new one
    const first = channels[0];
    if (first === undefined) throw new Error('no first channel');
    first.failing = true;
    await deliver(fixAt(33.9));
    now = 31_000;
    await deliver(fixAt(33.91, 10, now));
    expect(handlers).toHaveLength(2);
    handlers[1]?.onEnded?.({ sessionId: SESSION });
    expect(heard).toEqual([SESSION]);
    off();
  });

  it('says nothing for an event that arrives after the task stopped', async () => {
    const { p, handlers } = listening();
    await startLiveSharing(session(), p);
    const heard: string[] = [];
    const off = onLiveEnded((id) => heard.push(id));
    await stopLiveSharing();
    handlers[0]?.onEnded?.({ sessionId: SESSION });
    expect(heard).toEqual([]);
    off();
  });

  it('survives a listener that throws', async () => {
    const { p, handlers } = listening();
    await startLiveSharing(session(), p);
    const heard: string[] = [];
    const off1 = onLiveEnded(() => {
      throw new Error('boom');
    });
    const off2 = onLiveEnded((id) => heard.push(id));
    expect(() => handlers[0]?.onEnded?.({ sessionId: SESSION })).not.toThrow();
    expect(heard).toEqual([SESSION]);
    off1();
    off2();
  });
});

describe('the arrival watch (B38c, 04 §6.1)', () => {
  const watch = () => ({
    detector: { consider: jest.fn(), rearm: jest.fn() },
    onArrival: jest.fn(),
  });
  const EVENT = {
    evidence: { dwellS: 60, distBucket: 'le150' as const },
    confirmedAtMs: 1,
  };

  it('hands every fix to the detector with the device clock, the mock flag and the speed, whatever the throttle does', async () => {
    const w = watch();
    now = 5000;
    await startLiveSharing({ ...session(), arrival: w }, ports());
    await deliver({
      coords: { ...coords, latitude: 33.9, accuracy: 10, speed: 0.5 },
      mocked: true, // Android puts the flag on the location, not on its coords
      timestamp: now,
    });
    await deliver(fixAt(33.9, 10, now + 1000)); // the throttle sends nothing for it (inside the start zone)
    expect(w.detector.consider).toHaveBeenCalledTimes(2);
    expect(w.detector.consider).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        latitude: 33.9,
        accuracy: 10,
        mocked: true,
        speed: 0.5,
        timestamp: 5000,
      }),
      5000,
    );
  });

  it('calls onArrival once with the event the detector gives', async () => {
    const w = watch();
    w.detector.consider.mockReturnValueOnce(null).mockReturnValueOnce(EVENT);
    await startLiveSharing({ ...session(), arrival: w }, ports());
    await deliver(fixAt(33.9));
    expect(w.onArrival).not.toHaveBeenCalled();
    await deliver(fixAt(33.9));
    expect(w.onArrival).toHaveBeenCalledTimes(1);
    expect(w.onArrival).toHaveBeenCalledWith(EVENT);
  });

  it('survives a detector or a callback that throws: the position still goes out', async () => {
    const w = watch();
    w.detector.consider.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    w.detector.consider.mockReturnValueOnce(EVENT);
    w.onArrival.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    await startLiveSharing({ ...session(), arrival: w }, ports());
    await deliver(fixAt(33.9));
    now += 40_000;
    await deliver(fixAt(33.9, 10, now));
    expect(sent).toHaveLength(2);
  });

  it('keeps watching after a switch to a new topic, and stops with the task', async () => {
    const w = watch();
    await startLiveSharing({ ...session(), arrival: w }, ports());
    await switchLiveTopic(session(SESSION_2));
    await deliver(fixAt(33.9));
    expect(w.detector.consider).toHaveBeenCalledTimes(1);
    await stopLiveSharing();
    await deliver(fixAt(33.9));
    expect(w.detector.consider).toHaveBeenCalledTimes(1);
  });

  it('works without a watch: nothing is asked of a session that has none', async () => {
    await startLiveSharing(session(), ports());
    await deliver(fixAt(33.9));
    expect(sent).toHaveLength(1);
  });
});
