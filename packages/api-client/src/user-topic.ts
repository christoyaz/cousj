// The member's own `user:<uid>` topic, shared (B25, B38a part 4; 02 §7.2; 05 §8): the database sends the app
// events on it (notification.created, account.changed, live.restart), and the app has more than one listener. realtime-js
// hands back the channel it still holds for a topic, so a listener that joined on its own would be given a channel
// already joined (whose subscribe never answers again), and the first to leave would remove it for the rest. So the
// listeners of one client and topic share one channel, made for the first and removed after the last leaves; an event
// is bound once per channel, by the first listener that wants it (a broadcast listener may be added to a joined
// channel). A rejoin waits for the old channel's removal (trip-topic.ts), a client that throws reads as a
// subscription that does nothing (the next listener tries again), and a listener that throws is swallowed, so it
// never starves the others. The server lets in no one but the member (02 §7.2, 08 §6.8); a non-UUID id joins nothing.
import {
  parseGroupRosterChanged,
  parseLiveRestart,
  parseNotificationCreated,
} from '@cousj/schemas';
import type { LiveRestart, NotificationCreated } from '@cousj/schemas';

/** The part of a realtime-js channel the user: topic uses. */
export interface UserTopicChannel {
  on(
    type: 'broadcast',
    filter: { event: string },
    callback: (message: { event: string; payload: unknown }) => void,
  ): UserTopicChannel;
  subscribe(callback?: (status: string, error?: Error) => void): unknown;
}

/** The part of a client the user: topic uses; a SupabaseClient has it. */
export interface UserTopicClient {
  channel(topic: string, options: { config: { private: true } }): UserTopicChannel;
  removeChannel(channel: UserTopicChannel): Promise<unknown>;
}

type UserTopicEvent =
  'notification.created' | 'account.changed' | 'live.restart' | 'roster_changed';

interface Listener {
  events: readonly UserTopicEvent[];
  onEvent: (event: UserTopicEvent, payload: unknown) => void;
  onJoined: () => void;
}

interface Entry {
  listeners: Set<Listener>;
  channel: UserTopicChannel | undefined;
  /** The server let the channel in, and no loss since. */
  joined: boolean;
  /** open() has run: a channel still missing then was refused, and the next listener tries again. */
  attempted: boolean;
}

// Per client: the entry of each topic in use, and the removals still running (the closing channel must not be handed
// back to a new join).
const hubs = new WeakMap<
  UserTopicClient,
  { entries: Map<string, Entry>; removals: Map<string, Promise<unknown>> }
>();

// What is bound on each channel object. realtime-js hands the same channel back after a subscribe that threw (it is
// never removed, so a retry or a later join gets it again): the record belongs to the channel, so an event is bound
// once, and it names the entry whose listeners the bound handlers call, which is always the newest to use the channel.
const bound = new WeakMap<UserTopicChannel, { events: Set<UserTopicEvent>; entry: Entry }>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A listener's own fault is not the topic's: the next event, and the other listeners, still arrive. */
function safely<A extends unknown[]>(call: (...args: A) => void, ...args: A): void {
  try {
    call(...args);
  } catch {
    // swallowed on purpose; nothing is logged (an event may carry an id)
  }
}

function bind(entry: Entry, event: UserTopicEvent): void {
  const channel = entry.channel;
  if (channel === undefined) return;
  let record = bound.get(channel);
  if (record === undefined) {
    record = { events: new Set(), entry };
    bound.set(channel, record);
  }
  record.entry = entry;
  if (record.events.has(event)) return;
  record.events.add(event);
  const owner = record;
  channel.on('broadcast', { event }, (message) => {
    if (message.event !== event) return;
    const { listeners } = owner.entry;
    for (const listener of [...listeners]) {
      // a listener an earlier handler of this very event unsubscribed hears nothing more
      if (listeners.has(listener) && listener.events.includes(event)) {
        safely(listener.onEvent, event, message.payload);
      }
    }
  });
}

function open(client: UserTopicClient, topic: string, entry: Entry): void {
  if (entry.listeners.size === 0) return;
  entry.attempted = true;
  try {
    const channel = client.channel(topic, { config: { private: true } });
    entry.channel = channel;
    for (const listener of entry.listeners) for (const event of listener.events) bind(entry, event);
    channel.subscribe((status) => {
      if (entry.listeners.size === 0) return;
      if (status === 'SUBSCRIBED') {
        entry.joined = true;
        for (const listener of [...entry.listeners]) {
          if (entry.listeners.has(listener)) safely(listener.onJoined);
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        entry.joined = false;
      }
    });
  } catch {
    entry.channel = undefined; // no socket: nothing is joined, nothing is logged
  }
}

/**
 * Joins `user:<userId>` for one listener, sharing the channel with the others of this client; null, joining
 * nothing, for an id that is not a UUID. `onJoined` is called at each join, and after the join for a listener
 * that came later: an event sent while the topic was not joined is never replayed, so a caller reads again then.
 */
function joinUserTopic(
  client: UserTopicClient,
  userId: string,
  listener: Listener,
): { unsubscribe(): void } | null {
  if (!UUID.test(userId)) return null;
  const topic = `user:${userId}`;
  let hub = hubs.get(client);
  if (hub === undefined) {
    hub = { entries: new Map(), removals: new Map() };
    hubs.set(client, hub);
  }
  const { entries, removals } = hub;
  let entry = entries.get(topic);
  let live = true;
  if (entry === undefined) {
    const made: Entry = {
      listeners: new Set([listener]),
      channel: undefined,
      joined: false,
      attempted: false,
    };
    entry = made;
    entries.set(topic, made);
    const before = removals.get(topic);
    if (before === undefined) open(client, topic, made);
    else {
      void before.then(() => {
        open(client, topic, made);
      });
    }
  } else {
    entry.listeners.add(listener);
    if (entry.attempted && entry.channel === undefined) open(client, topic, entry);
    else for (const event of listener.events) bind(entry, event);
    const now = entry;
    if (now.joined) {
      queueMicrotask(() => {
        if (live && now.joined) safely(listener.onJoined);
      });
    }
  }
  const held = entry;

  return {
    unsubscribe() {
      if (!live) return;
      live = false;
      held.listeners.delete(listener);
      if (held.listeners.size > 0) return;
      if (entries.get(topic) === held) entries.delete(topic);
      const channel = held.channel;
      if (channel === undefined) return;
      const removal = Promise.resolve()
        .then(() => client.removeChannel(channel))
        .catch(() => undefined);
      removals.set(topic, removal);
      void removal.then(() => {
        if (removals.get(topic) === removal) removals.delete(topic);
      });
    },
  };
}

/** What subscribeLiveRestart passes on: see live-session.ts. */
export function joinLiveRestart(
  client: UserTopicClient,
  userId: string,
  handlers: { onRestart(restart: LiveRestart): void; onJoined(): void },
): { unsubscribe(): void } | null {
  return joinUserTopic(client, userId, {
    events: ['live.restart'],
    onEvent: (_event, payload) => {
      const restart = parseLiveRestart(payload);
      if (restart !== null) handlers.onRestart(restart);
    },
    onJoined: () => {
      handlers.onJoined();
    },
  });
}

export interface NotificationHandlers {
  /** A notification.created arrived: the inbox row that was made. The app reads the inbox and its count again. */
  onCreated(created: NotificationCreated): void;
  /**
   * The topic is joined, the first time and after each loss. An event sent while it was not joined is never
   * replayed (and one sent before Realtime streams can be lost, 02 §6.10), so the caller reads the inbox again then.
   */
  onJoined(): void;
  /**
   * An account.changed arrived (a suspension, a ban or a lift): the app asks the server for the account's state
   * again (05 §6.1 "Any time", §8). The event's own status is not trusted or passed on.
   */
  onAccountChanged?(): void;
}

/** Joins `user:<userId>` and hands on each well-formed notification.created; null, joining nothing, for a bad id. */
export function subscribeNotifications(
  client: UserTopicClient,
  userId: string,
  handlers: NotificationHandlers,
): { unsubscribe(): void } | null {
  return joinUserTopic(client, userId, {
    events:
      handlers.onAccountChanged === undefined
        ? ['notification.created']
        : ['notification.created', 'account.changed'],
    onEvent: (event, payload) => {
      if (event === 'account.changed') {
        handlers.onAccountChanged?.();
        return;
      }
      const created = parseNotificationCreated(payload);
      if (created !== null) handlers.onCreated(created);
    },
    onJoined: () => {
      handlers.onJoined();
    },
  });
}

/** B92: a trip group of the member's lost someone, so its topic_key changed: read it again. */
export function subscribeGroupRoster(
  client: UserTopicClient,
  userId: string,
  handlers: { onRoster(conversationId: string): void; onJoined(): void },
): { unsubscribe(): void } | null {
  return joinUserTopic(client, userId, {
    events: ['roster_changed'],
    onEvent: (_event, payload) => {
      const changed = parseGroupRosterChanged(payload);
      if (changed !== null) handlers.onRoster(changed.conversationId);
    },
    onJoined: () => {
      handlers.onJoined();
    },
  });
}
