// B12, the topic harness (design 09 §4.4 "Realtime"; 02 §7.2; 08 §6.8, PT-RT-01 user part; 01 §12, §7.4;
// PLAN F14), live against the local stack: two personas sign in through Keycloak and GoTrue as the app does
// (PKCE), and join Realtime with the app's own client (@cousj/api-client). The database sends through
// private.broadcast. Proven here: a member receives their own user: topic and nobody else does; a public
// join and an anonymous join are refused; the channel survives a token refresh; the frames are text, as the
// pinned protocol version says; the latency p50/p95. B28: the driver joins a trip: topic of their own trip and
// receives trip.updated; another member is refused and receives none of it (PT-RT-01, the trip part). B38a part 2:
// the driver sends a position on live:<session> and the booked passenger receives it, no one else sends or joins.
// Needs `pnpm dev:up`. Usage: pnpm int:test
// Every message this file sends is deleted from realtime.messages at the end; fictitious personas only.
import { spawn, execFileSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { join as joinPath } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import {
  REALTIME_VSN,
  createClient,
  openLiveChannel,
  sendMessage,
  subscribeConversation,
  subscribeLiveRestart,
  subscribeNotifications,
  subscribeTrip,
  liveWatchPorts,
  watchLiveCar,
  type RealtimeChannel,
} from '@cousj/api-client';
import { DB_CONTAINER } from '../checks/lib/containers.ts';
import { repoRoot } from '../checks/lib/repo.ts';
import { PERSONA_PASSWORD } from '../keycloak/realm.ts';
import {
  BACKENDS_QUERY,
  PLANTED_READY_DEADLINE_MS,
  READY_DEADLINE_MS,
  READY_QUERY,
  parseActiveSlots,
  probe,
  readyReport,
  startOf,
  waitForReplication,
} from './ready.ts';

const API = process.env['SUPABASE_API_URL'] ?? 'http://127.0.0.1:54321';
const AUTH = `${API}/auth/v1`;
const REDIRECT = 'cousj-dev://auth/callback';

/** What the CLI reports about the local stack. */
function stackStatus(): { PUBLISHABLE_KEY?: string; API_URL?: string } {
  const out = execFileSync(
    process.execPath,
    [joinPath(repoRoot, 'node_modules/supabase/dist/supabase.js'), 'status', '-o', 'json'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  return JSON.parse(out) as { PUBLISHABLE_KEY?: string; API_URL?: string };
}

/** The local stack's publishable key, from the CLI (a local default, never printed). */
function publishableKey(): string {
  const fromEnv = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const key = stackStatus().PUBLISHABLE_KEY;
  if (key === undefined) throw new Error('supabase status: no publishable key (is the stack up?)');
  return key;
}
const KEY = publishableKey();

/** A session for a persona: Keycloak's login page, GoTrue's callback, then the PKCE code exchange. */
async function signIn(username: string): Promise<{ access_token: string; refresh_token: string }> {
  const verifier = randomBytes(56).toString('hex');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({
    provider: 'keycloak',
    redirect_to: REDIRECT,
    scopes: 'openid profile email',
    code_challenge: challenge,
    code_challenge_method: 's256',
  });
  const start = await fetch(`${AUTH}/authorize?${query}`, { redirect: 'manual' });
  const page = await fetch(start.headers.get('location') ?? '', { redirect: 'manual' });
  const jar = page.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const action = /<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"/.exec(await page.text())?.[1];
  if (action === undefined) throw new Error(`${username}: no login form`);
  const login = await fetch(action.replaceAll('&amp;', '&'), {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
    body: new URLSearchParams({ username, password: PERSONA_PASSWORD, credentialId: '' }),
  });
  const back = await fetch(login.headers.get('location') ?? '', { redirect: 'manual' });
  const code = new URL(back.headers.get('location') ?? '').searchParams.get('code');
  if (code === null) throw new Error(`${username}: no code in the redirect`);
  const token = await fetch(`${AUTH}/token?grant_type=pkce`, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  if (!token.ok) throw new Error(`${username}: the code exchange failed (${String(token.status)})`);
  return (await token.json()) as { access_token: string; refresh_token: string };
}

/**
 * Each WebSocket frame a client sends or receives: its kind (text or binary) and its size; and, for a text
 * frame, which client's socket, the frame's topic and event, and its text (kept in memory only, never printed:
 * the join and access_token frames carry a token).
 */
interface Frame {
  direction: 'in' | 'out';
  kind: 'text' | 'binary';
  bytes: number;
  client?: string;
  topic?: string;
  event?: string;
  text?: string;
}
const frames: Frame[] = [];
const kindOf = (data: unknown): 'text' | 'binary' => (typeof data === 'string' ? 'text' : 'binary');
const sizeOf = (data: unknown): number =>
  typeof data === 'string'
    ? Buffer.byteLength(data)
    : data instanceof ArrayBuffer
      ? data.byteLength
      : ArrayBuffer.isView(data)
        ? data.byteLength
        : data instanceof Blob
          ? data.size
          : 0;

/** One frame, with its client's name and, for a vsn 1.0.0 text frame (one JSON object), its topic and event. */
function frameOf(client: string, direction: Frame['direction'], data: unknown): Frame {
  const frame: Frame = { direction, kind: kindOf(data), bytes: sizeOf(data), client };
  if (typeof data === 'string') {
    frame.text = data;
    try {
      const message = JSON.parse(data) as { topic?: unknown; event?: unknown };
      if (typeof message.topic === 'string') frame.topic = message.topic;
      if (typeof message.event === 'string') frame.event = message.event;
    } catch {
      // Not JSON: kept as text, with no topic or event.
    }
  }
  return frame;
}

/** Node's own WebSocket, recording every frame of one client's sockets (realtime-js takes a transport class). */
function recordingSocket(name: string): typeof WebSocket {
  return class RecordingSocket extends WebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.addEventListener('message', (event: MessageEvent) => {
        frames.push(frameOf(name, 'in', event.data));
      });
    }
    override send(data: Parameters<WebSocket['send']>[0]): void {
      frames.push(frameOf(name, 'out', data));
      super.send(data);
    }
  };
}

type Client = ReturnType<typeof client>;

/** The app's own client, without storage or its own refresh timer: the tests refresh by hand. */
function client(name: string) {
  return createClient(API, KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { transport: recordingSocket(name) },
  });
}

interface Joined {
  channel: RealtimeChannel;
  received: { event: string; payload: Record<string, unknown>; at: number }[];
}

/**
 * Joins a topic; resolves once subscribed, rejects with the server's reason when refused. A topic the client
 * still holds is refused at once (issue #100): supabase-js would hand back that same channel, whose subscribe
 * never answers again, and the join would only time out.
 */
function join(
  supabase: Client,
  topic: string,
  options: { private: boolean } = { private: true },
): Promise<Joined> {
  const leftover = supabase.getChannels().find((held) => held.topic === `realtime:${topic}`);
  if (leftover !== undefined) {
    return Promise.reject(
      new Error(
        `${topic}: this client already has a channel on realtime:${topic} (${leftover.state}), left behind by an earlier join`,
      ),
    );
  }
  const received: Joined['received'] = [];
  const channel = supabase.channel(topic, { config: { private: options.private } });
  channel.on('broadcast', { event: '*' }, (message: { event: string; payload: unknown }) => {
    received.push({
      event: message.event,
      payload: message.payload as Record<string, unknown>,
      at: performance.now(),
    });
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${topic}: no answer to the join within 10 s`));
    }, 10_000);
    channel.subscribe((state, error) => {
      const status: string = state;
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        resolve({ channel, received });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        clearTimeout(timer);
        void supabase.removeChannel(channel);
        reject(new Error(`${status}: ${error?.message ?? ''}`));
      }
    });
  });
}

/** The senders whose psql session is open: `until` fails at once, with psql's error, when one has failed. */
const senders = new Set<Sender>();

/** psql in the database container, as the owner, stopping on the first error. */
const PSQL = [
  'exec',
  '-i',
  DB_CONTAINER,
  'psql',
  '-U',
  'postgres',
  '-d',
  'postgres',
  '-X',
  '-q',
  '-At',
];

/**
 * One psql session in the database container, as the owner: private.broadcast is owner-only (02 §5.1). psql
 * stops on the first error (ON_ERROR_STOP), so its stderr and its exit are kept and reported by `until`,
 * `send` and `close`, never left for a timeout.
 */
class Sender {
  private readonly psql: ChildProcessWithoutNullStreams;
  private readonly closed: Promise<void>;
  private errors = '';
  private exit: number | null | undefined;
  readonly topics = new Set<string>();

  constructor() {
    this.psql = spawn('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1']);
    this.psql.stderr.on('data', (chunk: Buffer) => (this.errors += chunk.toString()));
    this.psql.stdin.on('error', (error) => (this.errors += `stdin: ${error.message}\n`));
    this.psql.stdout.resume();
    this.closed = new Promise((resolve) => {
      this.psql.on('close', (code) => {
        this.exit = code;
        resolve();
      });
    });
    senders.add(this);
  }

  /** psql's error, or its exit, once either has happened. */
  failure(): string | undefined {
    if (this.errors !== '') return `psql: ${this.errors}`;
    if (this.exit !== undefined) return `psql: the session ended (exit ${String(this.exit)})`;
    return undefined;
  }

  /** Sends notification.created with a new id on a user: topic; returns the id and when it was sent. */
  send(uid: string): { id: string; at: number } {
    const failure = this.failure();
    if (failure !== undefined) throw new Error(failure);
    const id = randomUUID();
    const topic = `user:${uid}`;
    this.topics.add(topic);
    // Both values are UUIDs made here, so nothing is quoted from outside.
    this.psql.stdin.write(
      `select private.broadcast('${topic}', 'notification.created', '{"notification_id": "${id}"}');\n`,
    );
    return { id, at: performance.now() };
  }

  /**
   * Sends trip.updated on a trip: topic (B28) with the trip row's own counters, which private.broadcast requires;
   * the trip id is a UUID made here. Returns when it was sent.
   */
  sendTrip(tripId: string, editSeq: number, routeVersion: number): { at: number } {
    const failure = this.failure();
    if (failure !== undefined) throw new Error(failure);
    const topic = `trip:${tripId}`;
    this.topics.add(topic);
    this.psql.stdin.write(
      `select private.broadcast('${topic}', 'trip.updated', '{"trip_id": "${tripId}", "edit_seq": ${String(editSeq)}, "route_version": ${String(routeVersion)}}');\n`,
    );
    return { at: performance.now() };
  }

  /**
   * Deletes every message this run sent, then ends the session. When psql has already stopped, the deletes run
   * in a psql of their own, so nothing is left behind, and the first error is still reported.
   */
  async close(): Promise<void> {
    senders.delete(this);
    // Each topic is `user:` or `trip:` and a UUID made here (or a literal of this file), so nothing is quoted from
    // outside.
    const deletes = [...this.topics]
      .map((topic) => `delete from realtime.messages where topic = '${topic}';\n`)
      .join('');
    if (this.exit === undefined && this.errors === '') {
      this.psql.stdin.write(deletes);
      this.psql.stdin.end();
      await this.closed;
    } else {
      this.psql.stdin.destroy();
      await this.closed;
      if (deletes !== '') {
        execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
          input: deletes,
          stdio: ['pipe', 'ignore', 'pipe'],
        });
      }
    }
    if (this.errors !== '') throw new Error(`psql: ${this.errors}`);
  }
}

/** psql in the database container as supabase_admin: only a superuser may end Realtime's own backends. */
const ADMIN_PSQL = [
  'exec',
  DB_CONTAINER,
  'psql',
  '-U',
  'supabase_admin',
  '-d',
  'postgres',
  '-X',
  '-v',
  'ON_ERROR_STOP=1',
  '-At',
  '-c',
];

/** How many of Realtime's broadcast replication slots are active (the query of tools/realtime/ready.ts). */
function activeSlots(): number {
  return parseActiveSlots(probe('docker', [...PSQL, '-c', READY_QUERY]));
}

/** Waits until the predicate holds, or fails after the timeout. */
async function until(predicate: () => boolean, what: string, ms = 10_000): Promise<void> {
  const end = performance.now() + ms;
  while (!predicate()) {
    for (const open of senders) {
      const failure = open.failure();
      if (failure !== undefined) throw new Error(failure);
    }
    if (performance.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/**
 * Waits until Realtime streams database broadcasts (issue #100; tools/realtime/ready.ts): a private join on
 * Karim's own topic, which starts the tenant's database connection when it is cold; the bounded wait for an
 * active replication slot; then one broadcast, which must arrive in the usual 10 s (no retry). Fails loudly
 * otherwise, and always removes its channel. The planted test alone passes its own bound (decision 12).
 */
async function realtimeReady(deadlineMs = READY_DEADLINE_MS): Promise<void> {
  // Which start the join meets (round 1 of the review): tenant.ts's refused probe alone does not say.
  const start = startOf(probe('docker', [...ADMIN_PSQL, BACKENDS_QUERY]));
  const started = performance.now();
  const warm = await join(karim, `user:${karimId}`);
  try {
    const { waitedMs, polls } = await waitForReplication({ activeSlots, deadlineMs });
    const { id } = sender.send(karimId);
    await until(
      () => warm.received.some((m) => m.payload['notification_id'] === id),
      'the readiness broadcast',
    );
    process.stdout.write(
      `${readyReport({ start, waitedMs, polls, totalMs: performance.now() - started })}\n`,
    );
  } finally {
    await karim.removeChannel(warm.channel);
  }
}

/**
 * Plants a cold start (issue #100): ends Realtime's replication connection as a superuser and waits until its
 * temporary slot is gone. Realtime keeps answering private joins meanwhile, and makes a new slot only after
 * its back-off of 5 s or more (v2.147.1, connect.ex): the window that the first join of a cold tenant meets.
 * Returns how many backends it ended.
 */
async function plantColdStart(): Promise<number> {
  const ended = probe('docker', [
    ...ADMIN_PSQL,
    "select count(*) filter (where pg_terminate_backend(pid)) from pg_stat_activity where application_name = 'realtime_replication_connection';",
  ]);
  await until(() => activeSlots() === 0, 'the replication slot to go', 5000);
  return Number(ended.trim());
}

/** The planted test's timeout: its own wait's bound, and 60 s for the bounded steps around it (below). */
const PLANTED_TEST_TIMEOUT_MS = PLANTED_READY_DEADLINE_MS + 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let karim: Client;
let maya: Client;
let karimId: string;
let mayaId: string;
let sender: Sender;
const clients: Client[] = [];

beforeAll(async () => {
  sender = new Sender();
  karim = client('karim');
  maya = client('maya');
  clients.push(karim, maya);
  for (const [supabase, username] of [
    [karim, 'karim.haddad'],
    [maya, 'maya.khoury'],
  ] as const) {
    const { error } = await supabase.auth.setSession(await signIn(username));
    if (error !== null) throw error;
  }
  karimId = (await karim.auth.getSession()).data.session?.user.id ?? '';
  mayaId = (await maya.auth.getSession()).data.session?.user.id ?? '';
  expect(karimId).toMatch(UUID);
  expect(mayaId).toMatch(UUID);
  expect(karimId).not.toBe(mayaId);
  // Issue #100: test 1's one broadcast was lost on a cold tenant; nothing is sent before Realtime streams.
  await realtimeReady();
});

/** Removes every channel of every client: the tidy-up after each test. */
async function removeEveryChannel(): Promise<void> {
  for (const supabase of clients) await supabase.removeAllChannels();
}

// Issue #100: a test that throws never reaches its own removeChannel. Removing every client's channels after
// each test keeps one failure to one test.
afterEach(removeEveryChannel);

afterAll(async () => {
  await removeEveryChannel();
  await sender.close();
});

describe('the user: topic, live (02 §7.2; 08 §6.8)', () => {
  it('a member joins their own topic privately and receives what the database sends', async () => {
    const own = await join(karim, `user:${karimId}`);
    const { id } = sender.send(karimId);
    await until(() => own.received.length === 1, 'the broadcast');
    expect(own.received[0]?.event).toBe('notification.created');
    expect(own.received[0]?.payload['notification_id']).toBe(id);
    await karim.removeChannel(own.channel);
  });

  it("a non-member is refused on another member's topic and receives 0 of its messages (PT-RT-01)", async () => {
    await expect(join(maya, `user:${karimId}`)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
    const owner = await join(karim, `user:${karimId}`);
    const other = await join(maya, `user:${mayaId}`);
    const ids: string[] = [];
    for (let index = 0; index < 5; index += 1) ids.push(sender.send(karimId).id);
    await until(() => owner.received.length === 5, 'the five broadcasts');
    // Time for a stray copy to arrive, had one been routed to the other member.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(other.received).toHaveLength(0);
    // Round 1 of the B12 review: `other` listens on Maya's own topic, so it cannot see a frame of Karim's topic.
    // Her socket itself is read instead: the harness sees it (her own join's reply), and no frame on it is a
    // broadcast of Karim's topic or carries one of the ids sent to him.
    const hers = frames.filter((frame) => frame.client === 'maya' && frame.direction === 'in');
    expect(
      hers.some(
        (frame) => frame.topic === `realtime:user:${mayaId}` && frame.event === 'phx_reply',
      ),
    ).toBe(true);
    expect(
      hers.filter(
        (frame) => frame.topic === `realtime:user:${karimId}` && frame.event === 'broadcast',
      ),
    ).toHaveLength(0);
    expect(
      hers.filter((frame) => ids.some((id) => frame.text?.includes(id) === true)),
    ).toHaveLength(0);
    await karim.removeChannel(owner.channel);
    await maya.removeChannel(other.channel);
  });

  it('a public join is refused: the tenant allows private channels only (01 §12)', async () => {
    await expect(join(karim, `user:${karimId}`, { private: false })).rejects.toThrow(
      /^CHANNEL_ERROR: PrivateOnly/,
    );
  });

  it('an anonymous private join is refused', async () => {
    const anon = client('anon');
    clients.push(anon);
    await expect(join(anon, `user:${karimId}`)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
  });

  // Round 1 of the B12 review: the old token is still valid here (1 h), so a broadcast alone proves nothing
  // about the hand-over. The new token must leave on the joined channel as an access_token push, and the server,
  // which checks every pushed token (the next test), must keep the channel. The drop at the old token's expiry
  // itself is not reached locally.
  it('the channel survives a token refresh: the new token is pushed to the server and kept (PLAN F14)', async () => {
    const own = await join(karim, `user:${karimId}`);
    const topic = `realtime:user:${karimId}`;
    const before = (await karim.auth.getSession()).data.session?.access_token;
    const { data, error } = await karim.auth.refreshSession();
    expect(error).toBeNull();
    const after = data.session?.access_token;
    expect(after).toBeDefined();
    expect(after !== before).toBe(true); // a boolean, so a failure never prints either token
    await until(() => karim.realtime.accessTokenValue === after, 'the socket to take the token');
    // Compared as booleans, so a failure never prints a token.
    const pushed = (): boolean =>
      frames.some(
        (frame) =>
          frame.client === 'karim' &&
          frame.direction === 'out' &&
          frame.topic === topic &&
          frame.event === 'access_token' &&
          frame.text !== undefined &&
          (JSON.parse(frame.text) as { payload?: { access_token?: string } }).payload
            ?.access_token === after,
      );
    await until(pushed, 'the access_token push of the new token');
    const pushedAt = frames.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(
      frames
        .slice(pushedAt)
        .filter(
          (frame) =>
            frame.client === 'karim' &&
            frame.topic === topic &&
            ['phx_error', 'phx_close', 'system'].includes(frame.event ?? ''),
        ),
    ).toHaveLength(0);
    const { id } = sender.send(karimId);
    await until(
      () => own.received.some((m) => m.payload['notification_id'] === id),
      'the broadcast',
    );
    expect(own.channel.state).toBe('joined');
    await karim.removeChannel(own.channel);
  });

  it('the server checks a token handed over mid-session: a bad one closes the channel', async () => {
    const control = client('control');
    clients.push(control);
    const { error } = await control.auth.setSession(await signIn('jad.tannous'));
    expect(error).toBeNull();
    const uid = (await control.auth.getSession()).data.session?.user.id ?? '';
    const own = await join(control, `user:${uid}`);
    await control.realtime.setAuth('not-a-jwt');
    await until(() => own.channel.state !== 'joined', 'the channel to leave the joined state');
    sender.send(uid);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(own.received).toHaveLength(0);
  });
});

describe('the protocol and the latency (01 §12, §7.4)', () => {
  // Round 1 of the B12 review: the test makes its own join and broadcast, so it holds alone and in any order,
  // and it needs an inbound broadcast frame, the kind vsn 2.0.0 would make binary.
  it(`speaks vsn ${REALTIME_VSN} with text frames only`, async () => {
    expect(new URL(karim.realtime.endpointURL()).searchParams.get('vsn')).toBe('1.0.0');
    const start = frames.length;
    const own = await join(karim, `user:${karimId}`);
    const { id } = sender.send(karimId);
    await until(
      () => own.received.some((m) => m.payload['notification_id'] === id),
      'the broadcast',
    );
    await karim.removeChannel(own.channel);
    const mine = frames.slice(start).filter((frame) => frame.client === 'karim');
    expect(
      mine.some(
        (frame) => frame.direction === 'in' && frame.event === 'broadcast' && frame.kind === 'text',
      ),
    ).toBe(true);
    expect(new Set(mine.map((frame) => frame.kind))).toEqual(new Set(['text']));
    expect(new Set(frames.map((frame) => frame.kind))).toEqual(new Set(['text']));
  });

  it('measures the latency from the send to the event, p50 and p95 over 100 messages', async () => {
    const own = await join(karim, `user:${karimId}`);
    const latencies: number[] = [];
    for (let index = 0; index < 100; index += 1) {
      const { id, at } = sender.send(karimId);
      await until(
        () => own.received.some((m) => m.payload['notification_id'] === id),
        'a broadcast',
      );
      const got = own.received.find((m) => m.payload['notification_id'] === id);
      latencies.push((got?.at ?? at) - at);
    }
    latencies.sort((a, b) => a - b);
    const at = (q: number): number => latencies[Math.ceil(q * latencies.length) - 1] ?? 0;
    const largest = Math.max(...frames.map((frame) => frame.bytes));
    process.stdout.write(
      `realtime latency over ${String(latencies.length)} messages: p50 ${at(0.5).toFixed(1)} ms, p95 ${at(0.95).toFixed(1)} ms, max ${at(1).toFixed(1)} ms; frames: ${String(frames.length)}, all text, largest ${String(largest)} bytes\n`,
    );
    // A sanity bound, not a target: 01 §15 sets the real ones with B101's load test.
    expect(at(0.95)).toBeLessThan(2000);
    await karim.removeChannel(own.channel);
  });
});

// Round 1 of the B12 review: a statement that fails must fail the test that waits on it with psql's own error,
// and the run must still end and clean up, not wait for a broadcast that never comes.
describe('the harness itself', () => {
  it("a failing statement stops the wait with psql's error, and close still ends", async () => {
    const broken = new Sender();
    broken.send('not-a-uuid');
    await expect(until(() => false, 'nothing', 5000)).rejects.toThrow(
      /^psql: [\s\S]*invalid_input/,
    );
    await expect(broken.close()).rejects.toThrow(/invalid_input/);
  }, 20_000);

  // Issue #100, the cause: on a cold tenant Realtime answered the first private join before its replication
  // slot existed, and the slot streams only what is written after it is made, so test 1's one broadcast was
  // lost. The harness waits for an active slot before it sends; a planted cold start proves the wait. Its wait
  // alone has a bound that covers one failed replication start after the plant (ready.ts; round 2, R2-5,
  // decision 12). The test's timeout adds 60 s for the bounded steps around that wait: the plant's probe and its
  // wait for the slot to go, the start probe and activeSlots(), 5 s each; two joins and two broadcasts, 10 s each.
  it(
    'a planted cold start is waited out: the first broadcast after it arrives',
    async () => {
      expect(await plantColdStart()).toBeGreaterThanOrEqual(1);
      expect(activeSlots()).toBe(0);
      await realtimeReady(PLANTED_READY_DEADLINE_MS);
      const own = await join(karim, `user:${karimId}`);
      const { id } = sender.send(karimId);
      await until(
        () => own.received.some((m) => m.payload['notification_id'] === id),
        'the broadcast',
      );
      expect(own.received.find((m) => m.payload['notification_id'] === id)?.event).toBe(
        'notification.created',
      );
    },
    PLANTED_TEST_TIMEOUT_MS,
  );

  // Issue #100 (CI, the db job): a test that failed before its removeChannel left its channel behind, and
  // supabase-js hands that same, already joined channel to the next join of the topic, whose subscribe then
  // never answers. So one lost message failed six tests, each after 10 s. A join on a topic the client still
  // holds must fail at once, and say why.
  it('a join on a topic the client still holds fails at once, naming the leftover channel', async () => {
    await join(karim, `user:${karimId}`); // left open on purpose, as a test that throws leaves it
    const started = performance.now();
    await expect(join(karim, `user:${karimId}`)).rejects.toThrow(
      /^user:[0-9a-f-]{36}: this client already has a channel on realtime:user:/,
    );
    expect(performance.now() - started).toBeLessThan(1000);
  }, 20_000);

  // In the file's order this runs after the test above, which leaves its channel open: the tidy-up after each
  // test removed it. Alone (`-t`), or after the test above failed before its join, that first check proves
  // nothing, so the test leaves a channel of its own and checks it once the test is over (round 2 of the
  // review: round 1 called the tidy-up's body itself, which proved the body but not that the afterEach runs).
  // Vitest runs onTestFinished after the afterEach hooks, and an error there fails this test.
  it('no client holds a channel when a test starts: the tidy-up after each test removed them', async () => {
    const held = (): number[] => clients.map((supabase) => supabase.getChannels().length);
    expect(held()).toEqual(clients.map(() => 0));
    await join(karim, `user:${karimId}`); // left open on purpose, for the afterEach to remove
    expect(karim.getChannels()).toHaveLength(1);
    onTestFinished(() => {
      expect(held(), 'the tidy-up after each test (afterEach) left a channel').toEqual(
        clients.map(() => 0),
      );
    });
  }, 20_000);
});

/**
 * B28: a scheduled trip of Karim's to CST in five days, written as the owner (no fixture exists on the live
 * stack); removed with its messages at the end. The id is a UUID made here, so nothing is quoted from outside.
 */
function plantTrip(tripId: string, driverId: string): void {
  execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
    input: `insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
      departure_at, latest_arrival_at, window_end_at, seats_total)
    select '${tripId}', d.day, '${driverId}', c.id, 'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik',
      (d.day + time '06:00') at time zone 'Asia/Beirut', (d.day + time '06:40') at time zone 'Asia/Beirut',
      (d.day + time '07:10') at time zone 'Asia/Beirut', 3
    from public.campuses as c, (select (now() at time zone 'Asia/Beirut')::date + 5 as day) as d where c.code = 'CST';\n`,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}
function removeTrip(tripId: string): void {
  execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
    input: `delete from public.trips where id = '${tripId}';\n`,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
}

/**
 * The payload Realtime delivered on a topic, read from the socket's own frames: the app's parsers see it after
 * the Realtime server has added its own `id` (the message's id) to it, which a hand-written payload never carries.
 */
function deliveredPayloads(
  client: string,
  topic: string,
  event: string,
  since = 0,
): Record<string, unknown>[] {
  return frames
    .slice(since)
    .filter((f) => f.client === client && f.direction === 'in' && f.topic === `realtime:${topic}`)
    .flatMap((f) => {
      const message = JSON.parse(f.text ?? 'null') as {
        payload?: { event?: string; payload?: Record<string, unknown> };
      };
      const inner = message.payload;
      return f.event === 'broadcast' && inner?.event === event ? [inner.payload ?? {}] : [];
    });
}

describe('the trip: topic, live (B28; 02 §7.2; 08 §6.8, PT-RT-01 trip part)', () => {
  it("the driver receives trip.updated on their trip's topic; another member is refused and receives none", async () => {
    const tripId = randomUUID();
    plantTrip(tripId, karimId);
    onTestFinished(() => {
      removeTrip(tripId);
    });
    await expect(join(maya, `trip:${tripId}`)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
    const driver = await join(karim, `trip:${tripId}`);
    const other = await join(maya, `user:${mayaId}`);
    // The planted row's own counters (edit_seq 1, route_version 0): private.broadcast refuses any others.
    sender.sendTrip(tripId, 1, 0);
    await until(() => driver.received.length === 1, 'the trip broadcast');
    expect(driver.received[0]?.event).toBe('trip.updated');
    // Realtime adds the message id to the payload it delivers.
    expect(driver.received[0]?.payload).toMatchObject({
      trip_id: tripId,
      edit_seq: 1,
      route_version: 0,
    });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(other.received).toHaveLength(0);
    expect(
      frames.filter(
        (frame) =>
          frame.client === 'maya' &&
          frame.direction === 'in' &&
          frame.text?.includes(tripId) === true &&
          frame.event === 'broadcast',
      ),
    ).toHaveLength(0);
    await karim.removeChannel(driver.channel);
    await maya.removeChannel(other.channel);
  });

  it("the app's own subscribeTrip hands on the trip.updated Realtime delivers, message id and all", async () => {
    const tripId = randomUUID();
    plantTrip(tripId, karimId);
    onTestFinished(() => {
      removeTrip(tripId);
    });
    const updates: unknown[] = [];
    const statuses: string[] = [];
    const subscription = subscribeTrip(karim, tripId, {
      onUpdated: (update) => updates.push(update),
      onStatus: (status) => statuses.push(status),
    });
    expect(subscription).not.toBeNull();
    onTestFinished(() => subscription?.unsubscribe());
    await until(() => statuses.includes('joined'), 'the app joins the trip topic');
    sender.sendTrip(tripId, 1, 0);
    await until(
      () => deliveredPayloads('karim', `trip:${tripId}`, 'trip.updated').length === 1,
      'the trip broadcast reaches the socket',
    );
    // The premise: what arrived carries a field of Realtime's own besides the three of the event.
    const delivered = deliveredPayloads('karim', `trip:${tripId}`, 'trip.updated')[0];
    expect(Object.keys(delivered ?? {}).sort()).toEqual([
      'edit_seq',
      'id',
      'route_version',
      'trip_id',
    ]);
    await until(() => updates.length === 1, "the app's handler fires");
    expect(updates[0]).toEqual({ tripId, editSeq: 1, routeVersion: 0 });
  });
});

/**
 * B35 part 1b: a confirmed booking for the passenger on a planted trip of the driver, which opens its conversation
 * through the booking trigger; both members are marked onboarded for the test (conversation membership asks for
 * an active member) and put back after. Returns the conversation's id and the undo.
 */
function plantConversation(
  driverId: string,
  passengerId: string,
): { conversationId: string; undo: () => void } {
  const tripId = randomUUID();
  const bookingId = randomUUID();
  plantTrip(tripId, driverId);
  const out = execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
    input: `create temp table onboarded_now as
      with u as (update public.profile_private set onboarded_at = now()
        where user_id in ('${driverId}', '${passengerId}') and onboarded_at is null returning user_id)
      select user_id from u;
    insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
      window_end_at, edit_seq_seen)
    select '${bookingId}', t.id, '${passengerId}', t.driver_id, 'confirmed', 'Kaslik', t.departure_at, t.window_end_at, 1
    from public.trips as t where t.id = '${tripId}';
    select coalesce(string_agg(user_id::text, ','), '') from onboarded_now;
    select id from public.conversations where booking_id = '${bookingId}';\n`,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const [onboarded = '', conversationId = ''] = out.trim().split('\n');
  return {
    conversationId,
    undo: () => {
      const reset = onboarded
        .split(',')
        .filter((id) => UUID.test(id))
        .map((id) => `'${id}'`);
      execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
        input: `delete from realtime.messages where topic = 'conversation:${conversationId}';
        delete from public.bookings where id = '${bookingId}';
        delete from public.blocks where blocker_id in ('${driverId}', '${passengerId}')
          and blocked_id in ('${driverId}', '${passengerId}');
        ${reset.length > 0 ? `update public.profile_private set onboarded_at = null where user_id in (${reset.join(', ')});` : ''}\n`,
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      removeTrip(tripId);
    },
  };
}

/** Writes a message as the owner: the messages trigger broadcasts message.created on its topic. */
function writeMessage(conversationId: string, senderId: string, body: string): string {
  return execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
    input: `insert into public.messages (conversation_id, sender_id, kind, body)
      values ('${conversationId}', '${senderId}', 'text', '${body}') returning id;\n`,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

describe('the conversation: topic, live (B35; 02 §7.2; 08 §6.8 :650, PT-RT-01 and PT-RT-03 conversation part)', () => {
  it('both members receive message.created with the id alone; the body never travels', async () => {
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    onTestFinished(undo);
    expect(conversationId).toMatch(UUID);
    const driver = await join(karim, `conversation:${conversationId}`);
    const passenger = await join(maya, `conversation:${conversationId}`);
    const messageId = writeMessage(conversationId, mayaId, 'A fictitious line for the topic test.');
    await until(
      () => driver.received.length === 1 && passenger.received.length === 1,
      'the message.created broadcast',
    );
    for (const member of [driver, passenger]) {
      expect(member.received[0]?.event).toBe('message.created');
      // Realtime adds its own message id to the payload it delivers; the body is never in it.
      expect(member.received[0]?.payload).toMatchObject({ message_id: Number(messageId) });
      expect(JSON.stringify(member.received[0]?.payload)).not.toContain('fictitious');
    }
    expect(
      frames.filter(
        (frame) => frame.direction === 'in' && frame.text?.includes('fictitious line') === true,
      ),
    ).toHaveLength(0);
    await karim.removeChannel(driver.channel);
    await maya.removeChannel(passenger.channel);
  });

  it('a member who is not in the thread is refused and receives none; a block refuses a new join at once', async () => {
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    onTestFinished(undo);
    // A thread whose passenger is gone (a deleted account sets it null) is the driver's alone.
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `update public.conversations set passenger_id = null where id = '${conversationId}';\n`,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await expect(join(maya, `conversation:${conversationId}`)).rejects.toThrow(
      /^CHANNEL_ERROR: .*Unauthorized/,
    );
    const driver = await join(karim, `conversation:${conversationId}`);
    writeMessage(conversationId, karimId, 'Another fictitious line.');
    await until(() => driver.received.length === 1, 'the driver receives it');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    // Nothing of the thread reached the refused member's socket, on any topic.
    expect(
      frames.filter(
        (frame) =>
          frame.client === 'maya' &&
          frame.direction === 'in' &&
          frame.text?.includes(conversationId) === true &&
          frame.event === 'broadcast',
      ),
    ).toHaveLength(0);
    await karim.removeChannel(driver.channel);

    // Back to two members, then the passenger blocks the driver: neither may join (02 :1098, PT-RT-03).
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `update public.conversations set passenger_id = '${mayaId}' where id = '${conversationId}';
      insert into public.blocks (blocker_id, blocked_id) values ('${mayaId}', '${karimId}');\n`,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await expect(join(karim, `conversation:${conversationId}`)).rejects.toThrow(
      /^CHANNEL_ERROR: .*Unauthorized/,
    );
    await expect(join(maya, `conversation:${conversationId}`)).rejects.toThrow(
      /^CHANNEL_ERROR: .*Unauthorized/,
    );
  });

  // PT-RT-02, PT-RT-03: a channel joined before a block or a cancellation. Realtime keeps a connection's
  // authorisation until a new token arrives (08 §6.8), so each case pushes one, as the app's refresh does.
  async function pushNewToken(member: Client): Promise<void> {
    const { data, error } = await member.auth.refreshSession();
    expect(error).toBeNull();
    const token = data.session?.access_token;
    await until(() => member.realtime.accessTokenValue === token, 'the socket to take the token');
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 3000));

  it('a block ends an open conversation: channel once the token is refreshed (PT-RT-02)', async () => {
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    onTestFinished(undo);
    const passenger = await join(maya, `conversation:${conversationId}`);
    writeMessage(conversationId, karimId, 'A fictitious line before the block.');
    await until(() => passenger.received.length === 1, 'the open channel receives');
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `insert into public.blocks (blocker_id, blocked_id) values ('${karimId}', '${mayaId}');\n`,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await pushNewToken(maya);
    writeMessage(conversationId, karimId, 'A fictitious line after the block.');
    await settle();
    expect(passenger.received).toHaveLength(1);
  });

  it('a cancelled seat ends an open trip: channel once the token is refreshed (PT-RT-03)', async () => {
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    onTestFinished(undo);
    const psql = (query: string): string =>
      execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
        input: `${query}\n`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      }).trim();
    const [tripId = '', bookingId = ''] = psql(
      `select b.trip_id, b.id from public.conversations as c join public.bookings as b on b.id = c.booking_id
       where c.id = '${conversationId}';`,
    ).split('|');
    const counters = (): [number, number] => {
      const [editSeq = '0', routeVersion = '0'] = psql(
        `select edit_seq, route_version from public.trips where id = '${tripId}';`,
      ).split('|');
      return [Number(editSeq), Number(routeVersion)];
    };
    const passenger = await join(maya, `trip:${tripId}`);
    sender.sendTrip(tripId, ...counters());
    await until(() => passenger.received.length === 1, 'the open channel receives');
    psql(
      `update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = '${bookingId}';`,
    );
    await pushNewToken(maya);
    const before = passenger.received.length;
    sender.sendTrip(tripId, ...counters());
    await settle();
    expect(passenger.received).toHaveLength(before);
  });

  it("the app's own subscribeConversation hands on the message.created Realtime delivers, message id and all", async () => {
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    onTestFinished(undo);
    const topic = `conversation:${conversationId}`;
    const seen: number[] = [];
    const statuses: string[] = [];
    const subscription = subscribeConversation(karim, conversationId, {
      onMessageCreated: (id) => seen.push(id),
      onStatus: (status) => statuses.push(status),
    });
    expect(subscription).not.toBeNull();
    onTestFinished(() => subscription?.unsubscribe());
    await until(() => statuses.includes('joined'), 'the app joins the conversation topic');
    const messageId = writeMessage(
      conversationId,
      mayaId,
      'A fictitious line for the parser test.',
    );
    await until(
      () => deliveredPayloads('karim', topic, 'message.created').length === 1,
      'the message broadcast reaches the socket',
    );
    // The premise: what arrived carries a field of Realtime's own besides message_id.
    const delivered = deliveredPayloads('karim', topic, 'message.created')[0];
    expect(Object.keys(delivered ?? {}).sort()).toEqual(['id', 'message_id']);
    await until(() => seen.length === 1, "the app's handler fires");
    expect(seen).toEqual([Number(messageId)]);
  });
});

/**
 * B38a part 2: a confirmed seat for the passenger on a planted trip of the driver, and the trip's active live session,
 * written as the owner as start_live_session would (the app's start needs a started trip and a consent). Returns
 * the session's id and the undo, which deletes the session, the seat and the trip. The trip runs and the flag is on
 * while it exists (the join checks both), and the flag is put back on, as shipped.
 */
function plantLiveSession(
  driverId: string,
  passengerId: string,
): { sessionId: string; tripId: string; expiresAtMs: number; undo: () => void } {
  const tripId = randomUUID();
  const bookingId = randomUUID();
  const sessionId = randomUUID();
  // two hours from now, to the whole second, so a test can name the exact instant the row holds
  const expiresAtMs = Math.floor((Date.now() + 2 * 60 * 60 * 1000) / 1000) * 1000;
  plantTrip(tripId, driverId);
  // Both are marked onboarded for the test (the topic asks for an active member) and put back after.
  const onboarded = execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
    input: `create temp table onboarded_now as
      with u as (update public.profile_private set onboarded_at = now()
        where user_id in ('${driverId}', '${passengerId}') and onboarded_at is null returning user_id)
      select user_id from u;
    insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
      window_end_at, edit_seq_seen)
    select '${bookingId}', t.id, '${passengerId}', t.driver_id, 'confirmed', 'Kaslik', t.departure_at, t.window_end_at, 1
    from public.trips as t where t.id = '${tripId}';
    select coalesce(string_agg(user_id::text, ','), '') from onboarded_now;
    update public.trips set status = 'in_progress', started_at = now(), driver_started_at = now() where id = '${tripId}';
    update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
    insert into public.live_sessions (id, trip_id, driver_id, consent_version, started_at, expires_at)
    values ('${sessionId}', '${tripId}', '${driverId}', 'live_location@v2', now(), '${new Date(expiresAtMs).toISOString()}');\n`,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
  const reset = onboarded
    .split(',')
    .filter((id) => UUID.test(id))
    .map((id) => `'${id}'`);
  return {
    sessionId,
    tripId,
    expiresAtMs,
    undo: () => {
      execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
        input: `delete from realtime.messages where topic = 'live:${sessionId}';
        delete from public.live_sessions where id = '${sessionId}';
        update public.app_settings set value = 'true'::jsonb where key = 'features.live_location';
        delete from public.blocks where blocker_id in ('${driverId}', '${passengerId}')
          and blocked_id in ('${driverId}', '${passengerId}');
        delete from public.bookings where id = '${bookingId}';
        ${reset.length > 0 ? `update public.profile_private set onboarded_at = null where user_id in (${reset.join(', ')});` : ''}\n`,
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      removeTrip(tripId);
    },
  };
}

/** How many rows realtime.messages holds on a topic, as the owner. */
function storedOn(topic: string): number {
  return Number(
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `select count(*) from realtime.messages where topic = '${topic}';\n`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim(),
  );
}

describe('the word filter over PostgREST (B39; 08 §9.4)', () => {
  it('a refused line answers invalid_input with HTTP 400, and its hit is committed', async () => {
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    onTestFinished(undo);
    const sql = (input: string): string =>
      execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
        input,
        encoding: 'utf8',
      }).trim();
    const before = sql(
      `select value from public.app_settings where key = 'moderation.denylist';\n`,
    );
    const hits = `from private.rate_limit_counters where action = 'filter_hit@60' and subject = '${mayaId}'`;
    onTestFinished(() => {
      sql(`update public.app_settings set value = '${before}' where key = 'moderation.denylist';
        delete ${hits};\n`);
    });
    sql(`update public.app_settings set value = '["zzslur"]' where key = 'moderation.denylist';\n`);

    const answer = await maya.rpc('send_message', {
      p_conversation_id: conversationId,
      p_body: 'a zzslur line',
    });
    expect(answer.status).toBe(400);
    expect(answer.error).toMatchObject({ code: 'PT400', message: 'invalid_input' });
    const typed = await sendMessage(
      maya,
      conversationId,
      { body: 'a zzslur line' },
      randomUUID(),
      new AbortController().signal,
    );
    expect(typed).toMatchObject({ error: { code: 'invalid_input' } });

    // PostgREST cannot write this function's answer as GeoJSON: it would fail after the call and roll the hit back.
    // The function refuses that type itself. Called directly: the edge replaces the header (Caddyfile.tmpl).
    const session = (await maya.auth.getSession()).data.session;
    // The stack's own gateway, whatever API points at (the WAF lane points it at the edge).
    const direct = stackStatus().API_URL;
    if (direct === undefined) throw new Error('supabase status: no API URL (is the stack up?)');
    const geo = await Promise.all(
      ['a zzslur line', 'an ordinary line'].map(async (body) => {
        const response = await fetch(`${direct}/rest/v1/rpc/send_message`, {
          method: 'POST',
          headers: {
            apikey: KEY,
            authorization: `Bearer ${session?.access_token ?? ''}`,
            accept: 'application/geo+json',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ p_conversation_id: conversationId, p_body: body }),
        });
        return [response.status, await response.json()] as const;
      }),
    );
    expect(geo[0]).toEqual(geo[1]);
    expect(geo[0]?.[1]).toMatchObject({ message: 'invalid_input' });

    expect(sql(`select coalesce(sum(hits), 0) ${hits};\n`)).toBe('2');
    expect(
      sql(`select count(*) from public.messages where conversation_id = '${conversationId}';\n`),
    ).toBe('0');
  });
});

describe('the live: topic, live (B38a part 2; 02 §7.2; 08 §6.8, L-3, PT-LIVE-01..03)', () => {
  it('the driver sends a position and the booked passenger receives it; the passenger sends nothing; nothing is stored', async () => {
    const { sessionId, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    const topic = `live:${sessionId}`;
    const driver = await join(karim, topic);
    const passenger = await join(maya, topic);
    // A fictitious point on the sea off Beirut: the payload is the client's, the database never sees it (04 §5.4).
    const position = {
      v: 2,
      seq: 1,
      ts: 0,
      status: 'moving',
      lat: 33.9,
      lng: 35.4,
      acc: 8,
      hdg: 90,
    };
    await driver.channel.send({ type: 'broadcast', event: 'pos', payload: position });
    await until(() => passenger.received.length === 1, "the driver's position");
    expect(passenger.received[0]?.event).toBe('pos');
    expect(passenger.received[0]?.payload).toMatchObject({ seq: 1 });
    // Only the driver sends (PT-LIVE-03): the passenger's send reaches no one.
    await passenger.channel.send({
      type: 'broadcast',
      event: 'pos',
      payload: { ...position, seq: 2 },
    });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(driver.received).toHaveLength(0);
    // Never stored (02 DM-10, T-GEO-1): no row of realtime.messages holds the position.
    expect(storedOn(topic)).toBe(0);
    await karim.removeChannel(driver.channel);
    await maya.removeChannel(passenger.channel);
  });

  it('a session that ended refuses a new join, the driver included (PT-LIVE-01)', async () => {
    const { sessionId, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    const topic = `live:${sessionId}`;
    const passenger = await join(maya, topic);
    await maya.removeChannel(passenger.channel);
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `update public.live_sessions set ended_at = now(), end_reason = 'last_dropoff' where id = '${sessionId}';\n`,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await expect(join(maya, topic)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
    await expect(join(karim, topic)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
  });

  // The topic's own block check, proven behind the trigger: the row is planted with the triggers off, so the session
  // stays active and only rls_live_topic can refuse the blocked passenger.
  it('a block refuses the passenger a new join at once; the driver still joins (PT-RT-03)', async () => {
    const { sessionId, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    const topic = `live:${sessionId}`;
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `set session_replication_role = replica;
        insert into public.blocks (blocker_id, blocked_id) values ('${mayaId}', '${karimId}');\n`,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
    await expect(join(maya, topic)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
    const driver = await join(karim, topic);
    await karim.removeChannel(driver.channel);
  });

  // B38a EB2: a block really ends the session (live_ends_block), so the old topic refuses everyone, the driver too:
  // the driver's app starts a new session on a new topic (the roster change, PT-LIVE-04).
  it('a block ends the session with roster_changed: the old topic refuses both (PT-LIVE-04)', async () => {
    const { sessionId, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    const topic = `live:${sessionId}`;
    const ended = execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `insert into public.blocks (blocker_id, blocked_id) values ('${mayaId}', '${karimId}');
        select end_reason from public.live_sessions where id = '${sessionId}';\n`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    expect(ended).toContain('roster_changed');
    await expect(join(maya, topic)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
    await expect(join(karim, topic)).rejects.toThrow(/^CHANNEL_ERROR: .*Unauthorized/);
  });
});

// B38a part 2 (passenger side): the app's own watcher against the real stack. The passenger reads the trip's session
// row through RLS, joins the topic the row names and parses each `pos` Realtime delivers (the strict parser, the
// driver's own send rule, must take what the server really forwards, with or without a message id of its own).
describe("the live: topic, the passenger's own watcher (B38a part 2; 04 §5.5; 08 L-1)", () => {
  const sent = {
    v: 2,
    seq: 1,
    ts: 1_000,
    status: 'moving',
    lat: 33.9,
    lng: 35.4,
    acc: 10,
    hdg: 90,
    eta: { stops: [{ seq: 1, s: 120 }], src: 'model' },
  };

  it('the booked passenger sees the session and receives the driver position the server forwards', async () => {
    const { sessionId, tripId, expiresAtMs, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    const driver = await join(karim, `live:${sessionId}`);
    const seen: { pos: unknown[]; session: unknown[]; join: string[] } = {
      pos: [],
      session: [],
      join: [],
    };
    const watch = watchLiveCar(
      liveWatchPorts(maya as Parameters<typeof liveWatchPorts>[0], tripId),
      {
        onPos: (pos) => seen.pos.push(pos),
        onSession: (session) => seen.session.push(session),
        onJoin: (status) => seen.join.push(status),
      },
    );
    onTestFinished(() => {
      watch.close();
    });
    await until(() => seen.join.includes('joined'), 'the watcher to join the session topic');
    // `expiresAt` is the row's own time limit, which a booked passenger may read (08 §8.2): the phone infers "Sharing
    // ended (time limit)" from it (05 M36, 08 L-5). The same instant the row holds, as the server prints it.
    expect(seen.session[0]).toEqual({
      status: 'active',
      sessionId,
      expiresAt: expect.any(String) as string,
    });
    expect(Date.parse((seen.session[0] as { expiresAt: string }).expiresAt)).toBe(expiresAtMs);
    await driver.channel.send({ type: 'broadcast', event: 'pos', payload: sent });
    await until(() => seen.pos.length === 1, "the driver's position at the watcher");
    // the app's own parsed copy: the driver's fields, and no key of the server's
    expect(seen.pos[0]).toEqual(sent);
    await karim.removeChannel(driver.channel);
  });
});

// B38a security fix M1 (re-review 17 Dec 2026; 08 §23 "authorization cached for the connection's life", AC-09, AC-10):
// the channels are OPEN when the session ends (every case above removes them first, so this was never tested). Each
// end tells the driver and every joined watcher with live.ended, generic, on the topic they already hold; a roster
// change also sends the driver live.restart on his own user: topic.
describe('the live: topic, open channels when the session ends (M1; 08 L-5, L-6, AC-09, AC-10)', () => {
  const position = { v: 2, seq: 1, ts: 0, status: 'moving', lat: 33.9, lng: 35.4, acc: 8, hdg: 90 };
  // Realtime adds the message's own id to the payload it delivers.
  const bare = (payload: Record<string, unknown> | undefined): Record<string, unknown> =>
    Object.fromEntries(Object.entries(payload ?? {}).filter(([key]) => key !== 'id'));
  const sql = (text: string): void => {
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: text,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
  };
  const cases = [
    {
      name: 'a block (roster_changed)',
      reason: 'roster_changed',
      restart: true,
      end: (): string =>
        `insert into public.blocks (blocker_id, blocked_id) values ('${mayaId}', '${karimId}');`,
    },
    {
      name: 'the kill switch off (switched_off)',
      reason: 'switched_off',
      restart: false,
      end: (): string =>
        `update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';`,
    },
    {
      name: 'the 2 h cap (the trip-tick job)',
      reason: 'cap',
      restart: false,
      end: (sessionId: string): string =>
        `update public.live_sessions set started_at = now() - interval '3 hours', expires_at = now() - interval '1 second' where id = '${sessionId}';
         select private.job_stop_expired_live_sessions(now());`,
    },
  ];
  for (const { name, reason, restart, end } of cases) {
    it(`${name} tells the driver and the watcher on the open channel, generically`, async () => {
      const { sessionId, undo } = plantLiveSession(karimId, mayaId);
      onTestFinished(undo);
      onTestFinished(() => {
        sql(`delete from realtime.messages where event in ('live.ended', 'live.restart')
          and topic in ('live:${sessionId}', 'user:${karimId}');\n`);
      });
      const topic = `live:${sessionId}`;
      const driver = await join(karim, topic);
      const passenger = await join(maya, topic);
      const driverUser = await join(karim, `user:${karimId}`);
      await driver.channel.send({ type: 'broadcast', event: 'pos', payload: position });
      await until(() => passenger.received.length === 1, "the driver's position");
      sql(`${end(sessionId)}\n`);
      await until(
        () => passenger.received.some((m) => m.event === 'live.ended'),
        'live.ended for the watcher',
      );
      await until(
        () => driver.received.some((m) => m.event === 'live.ended'),
        'live.ended for the driver',
      );
      // Realtime adds the message id to the payload it delivers. Nothing but the session id and the word ended:
      // no reason, no coordinate, nothing a block could be read from.
      for (const side of [passenger, driver]) {
        const ended = side.received.filter((m) => m.event === 'live.ended');
        expect(ended).toHaveLength(1);
        expect(ended[0]?.payload).toMatchObject({ session_id: sessionId, reason: 'ended' });
        const rest = bare(ended[0]?.payload);
        expect(rest).toEqual({ session_id: sessionId, reason: 'ended' });
        expect(JSON.stringify(rest)).not.toContain(reason);
      }
      if (restart) {
        await until(
          () => driverUser.received.some((m) => m.event === 'live.restart'),
          'live.restart for the driver',
        );
        const restarts = driverUser.received.filter((m) => m.event === 'live.restart');
        expect(restarts).toHaveLength(1);
        const rest = bare(restarts[0]?.payload);
        expect(rest).toEqual({ session_id: sessionId });
      } else {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        expect(driverUser.received.filter((m) => m.event === 'live.restart')).toHaveLength(0);
      }
      // The watcher never gets live.restart (it is the driver's, on his own topic).
      expect(passenger.received.filter((m) => m.event === 'live.restart')).toHaveLength(0);
      await karim.removeChannel(driver.channel);
      await karim.removeChannel(driverUser.channel);
      await maya.removeChannel(passenger.channel);
    });
  }
});

// B38a client part 6c: what the DRIVER'S APP does with the real events. The case above reads the raw payloads; this one
// hands the same server events to the app's own functions (openLiveChannel with its live.ended handler,
// subscribeLiveRestart), which parse them strictly ({session_id, reason} and {session_id}). Realtime adds the message's
// own id to the payload it delivers: a parser that refuses that field would never fire in the app, whatever its unit
// tests with hand-written payloads say.
describe('the live: topic, what the app hears of the real live.ended and live.restart (B38a part 6c)', () => {
  const sql = (text: string): void => {
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: text,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
  };

  it("a block: the app's own listeners are called once each, with the session that ended", async () => {
    const { sessionId, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    onTestFinished(() => {
      sql(`delete from realtime.messages where event in ('live.ended', 'live.restart')
        and topic in ('live:${sessionId}', 'user:${karimId}');\n`);
    });
    const ended: string[] = [];
    const restarts: string[] = [];
    let joined = 0;
    const live = await openLiveChannel(karim, `live:${sessionId}`, (e) => ended.push(e.sessionId));
    const watcher = subscribeLiveRestart(karim, karimId, {
      onRestart: (r) => restarts.push(r.sessionId),
      onJoined: () => (joined += 1),
    });
    await until(() => joined === 1, 'the join of the driver topic');
    sql(`insert into public.blocks (blocker_id, blocked_id) values ('${mayaId}', '${karimId}');\n`);
    await until(() => ended.length > 0, "live.ended reaching the app's handler");
    await until(() => restarts.length > 0, "live.restart reaching the app's handler");
    expect(ended).toEqual([sessionId]);
    expect(restarts).toEqual([sessionId]);
    watcher?.unsubscribe();
    await live.close();
  });

  it("the kill switch: the app's live.ended handler is called, and no live.restart reaches it", async () => {
    const { sessionId, undo } = plantLiveSession(karimId, mayaId);
    onTestFinished(undo);
    onTestFinished(() => {
      sql(`delete from realtime.messages where event in ('live.ended', 'live.restart')
        and topic in ('live:${sessionId}', 'user:${karimId}');\n`);
    });
    const ended: string[] = [];
    const restarts: string[] = [];
    let joined = 0;
    const live = await openLiveChannel(karim, `live:${sessionId}`, (e) => ended.push(e.sessionId));
    const watcher = subscribeLiveRestart(karim, karimId, {
      onRestart: (r) => restarts.push(r.sessionId),
      onJoined: () => (joined += 1),
    });
    await until(() => joined === 1, 'the join of the driver topic');
    sql(
      `update public.app_settings set value = 'false'::jsonb where key = 'features.live_location';\n`,
    );
    await until(() => ended.length > 0, "live.ended reaching the app's handler");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(ended).toEqual([sessionId]);
    expect(restarts).toEqual([]);
    watcher?.unsubscribe();
    await live.close();
  });
});

describe('the trip: topic, what the app hears of the real roster.changed (B38 part 1e)', () => {
  const sql = (text: string): void => {
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: text,
      stdio: ['pipe', 'ignore', 'pipe'],
    });
  };

  it("roster.changed: the app's trip listener is called when a seat is booked, with the trip", async () => {
    const tripId = randomUUID();
    const bookingId = randomUUID();
    plantTrip(tripId, karimId);
    onTestFinished(() => {
      sql(`delete from realtime.messages where topic = 'trip:${tripId}';
        delete from public.bookings where id = '${bookingId}';\n`);
      removeTrip(tripId);
    });
    const rosters: string[] = [];
    let joined = 0;
    const topic = subscribeTrip(karim, tripId, {
      onUpdated: () => undefined,
      onRosterChanged: (r) => rosters.push(r.tripId),
      onStatus: (status) => {
        if (status === 'joined') joined += 1;
      },
    });
    await until(() => joined >= 1, 'the join of the trip topic');
    sql(`insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at,
      window_end_at, edit_seq_seen)
      select '${bookingId}', t.id, '${mayaId}', t.driver_id, 'confirmed', 'Kaslik', t.departure_at, t.window_end_at, 1
      from public.trips as t where t.id = '${tripId}';\n`);
    await until(() => rosters.length > 0, "roster.changed reaching the app's handler");
    expect(rosters).toEqual([tripId]);
    // Realtime's own `id` rides on the payload it delivered; the parser accepts it and drops it.
    const delivered = deliveredPayloads('karim', `trip:${tripId}`, 'roster.changed');
    expect(delivered).toHaveLength(1);
    expect(Object.keys(delivered[0] ?? {}).sort()).toEqual(['id', 'trip_id']);
    expect(delivered[0]?.['trip_id']).toBe(tripId);
    expect(String(delivered[0]?.['id'])).toMatch(UUID);
    topic?.unsubscribe();
  });
});

describe('the user: topic, what the app hears of the real notification.created (B25)', () => {
  it("notification.created: the app's own listener is called once, with the notification, and the topic is shared with live.restart", async () => {
    const since = frames.length;
    const created: string[] = [];
    const restarts: string[] = [];
    let joined = 0;
    let restartJoined = 0;
    const inbox = subscribeNotifications(karim, karimId, {
      onCreated: (n) => created.push(n.notificationId),
      onJoined: () => (joined += 1),
    });
    const driver = subscribeLiveRestart(karim, karimId, {
      onRestart: (r) => restarts.push(r.sessionId),
      onJoined: () => (restartJoined += 1),
    });
    await until(() => joined >= 1 && restartJoined >= 1, 'the join of the member topic');
    expect(
      karim.getChannels().filter((held) => held.topic === `realtime:user:${karimId}`),
    ).toHaveLength(1);
    const sent = sender.send(karimId);
    await until(() => created.length > 0, "notification.created reaching the app's handler");
    expect(created).toEqual([sent.id]);
    expect(restarts).toEqual([]);
    // Realtime added the message id to the payload the parser was given: the old strict parser refused it.
    const delivered = deliveredPayloads('karim', `user:${karimId}`, 'notification.created', since);
    expect(delivered).toHaveLength(1);
    expect(Object.keys(delivered[0] ?? {})).toContain('id');
    expect(String(delivered[0]?.['id'])).toMatch(UUID);
    // The driver's listener leaving leaves the inbox's channel up.
    driver?.unsubscribe();
    sender.send(karimId);
    await until(() => created.length === 2, 'a second notification after the driver left');
    inbox?.unsubscribe();
  });
});

describe('the trip group: topic, live (B92; 05 M71; 08 §6.8 PT-RT-03, the group part)', () => {
  const sql = (query: string): string =>
    execFileSync('docker', [...PSQL, '-v', 'ON_ERROR_STOP=1'], {
      input: `${query}\n`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
  const flag = (value: boolean): string =>
    sql(
      `update public.app_settings set value = '${String(value)}' where key = 'features.group_chat';`,
    );

  it('a cancelled passenger loses the group at once; who remains is told and reads the new topic', async () => {
    flag(true);
    onTestFinished(() => void flag(false));
    // The confirmed seat opens the group, as in the app (the bookings trigger).
    const { conversationId, undo } = plantConversation(karimId, mayaId);
    const trip = `(select trip_id from public.conversations where id = '${conversationId}')`;
    const [tripId = '', groupId = '', firstKey = ''] = sql(
      `select c.trip_id, c.id, c.topic_key from public.conversations as c
       where c.trip_id = ${trip} and c.kind = 'trip_group';`,
    ).split('|');
    const topics = new Set<string>([`conversation:${firstKey}`]);
    onTestFinished(() => {
      const sent = [...topics].map((topic) => `'${topic}'`).join(', ');
      sql(`delete from realtime.messages where topic in (${sent});
        delete from public.messages where conversation_id = '${groupId}';
        delete from public.conversations where id = '${groupId}';`);
      undo();
    });
    expect(groupId).toMatch(UUID);
    expect(firstKey).toMatch(UUID);

    const driverUser = await join(karim, `user:${karimId}`);
    const passengerUser = await join(maya, `user:${mayaId}`);
    const driver = await join(karim, `conversation:${firstKey}`);
    const passenger = await join(maya, `conversation:${firstKey}`);
    writeMessage(groupId, karimId, 'A fictitious group line before the cancel.');
    await until(
      () => driver.received.length === 1 && passenger.received.length === 1,
      'both members receive the group line',
    );

    sql(
      `update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
       where trip_id = '${tripId}' and passenger_id = '${mayaId}';`,
    );
    const rosterNews = (joined: Joined) =>
      joined.received.filter((m) => m.event === 'roster_changed');
    await until(() => rosterNews(driverUser).length === 1, 'the driver is told the roster changed');
    expect(rosterNews(driverUser)[0]?.payload).toMatchObject({ conversation_id: groupId });
    const nextKey = sql(`select topic_key from public.conversations where id = '${groupId}';`);
    expect(nextKey).toMatch(UUID);
    expect(nextKey).not.toBe(firstKey);
    topics.add(`conversation:${nextKey}`);

    // Who left joins neither the new topic nor, again, the old one; who remains joins the new one.
    await expect(join(maya, `conversation:${nextKey}`)).rejects.toThrow(
      /^CHANNEL_ERROR: .*Unauthorized/,
    );
    const next = await join(karim, `conversation:${nextKey}`);
    writeMessage(groupId, karimId, 'A fictitious group line after the cancel.');
    await until(() => next.received.length === 1, 'the driver receives on the new topic');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    // Her channel, still open on the old topic with the old token, got nothing more, and no news of the roster.
    expect(passenger.received).toHaveLength(1);
    expect(rosterNews(passengerUser)).toHaveLength(0);
    expect(driver.received).toHaveLength(1);
    await maya.removeChannel(passenger.channel);
    await expect(join(maya, `conversation:${firstKey}`)).rejects.toThrow(
      /^CHANNEL_ERROR: .*Unauthorized/,
    );
  });
});
