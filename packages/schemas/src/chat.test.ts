// The chat's answers (B35; 03 §4.8; 05 M14, M42, §8; 02 §7.1, §7.2): list_conversations' threads,
// list_messages' page, send_message's stored message, mark_conversation_read's marker and the conversation:
// topic's message.created event. Each is parsed before use: a malformed one is null. A message a moderator
// removed keeps no body or code, and no other member's client_msg_id or a thread's closed_reason is ever kept.
import { describe, expect, it } from 'vitest';
import {
  parseConversationRead,
  parseConversations,
  parseMessageCreated,
  parseMessagePage,
  parseSentMessage,
} from './chat.ts';

// A thread as 20261215120000_b35_chat_reads.sql's private.conversation_view builds it, with PostgreSQL's jsonb
// timestamps and B31's trip object (private.request_trip).
const thread = {
  id: '5d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a',
  role: 'passenger',
  other_member: {
    id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
    first_name: 'Karim',
    last_name: 'Haddad',
    verified: true,
  },
  trip: {
    id: '0b7e4c1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d',
    status: 'scheduled',
    direction: 'to_campus',
    campus: {
      id: '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d',
      code: 'CST',
      short_name: 'CST Mar Roukoz',
    },
    departure_at: '2026-12-16T05:30:00+00:00',
    latest_arrival_at: '2026-12-16T06:15:00+00:00',
    seats_left: 2,
    route_version: 1,
    edit_seq: 0,
  },
  last_message: {
    kind: 'text',
    excerpt: "I'll be at the bus stop at 07:40",
    quick_reply_code: null,
    removed: false,
    at: '2026-12-15T17:12:00.123456+00:00',
    is_mine: false,
  },
  unread_count: 1,
  state: 'open',
  opened_at: '2026-12-15T09:00:00+00:00',
  read_only_at: '2026-12-23T06:15:00+00:00',
  purge_after: '2027-01-14T06:15:00+00:00',
  other_read_at: null,
};

const parsedThread = {
  id: '5d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a',
  role: 'passenger',
  otherMember: {
    id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
    firstName: 'Karim',
    lastName: 'Haddad',
    verified: true,
  },
  trip: {
    id: '0b7e4c1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d',
    status: 'scheduled',
    direction: 'to_campus',
    campus: {
      id: '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d',
      code: 'CST',
      shortName: 'CST Mar Roukoz',
    },
    departureAt: '2026-12-16T05:30:00+00:00',
  },
  lastMessage: {
    kind: 'text',
    excerpt: "I'll be at the bus stop at 07:40",
    quickReplyCode: null,
    removed: false,
    at: '2026-12-15T17:12:00.123456+00:00',
    mine: false,
  },
  unreadCount: 1,
  state: 'open',
  openedAt: '2026-12-15T09:00:00+00:00',
  readOnlyAt: '2026-12-23T06:15:00+00:00',
  purgeAfter: '2027-01-14T06:15:00+00:00',
  otherReadAt: null,
};

const text = {
  id: 1578,
  kind: 'text',
  body: 'Leaving now.',
  quick_reply_code: null,
  removed: false,
  created_at: '2026-12-15T17:12:00.123456+00:00',
  is_mine: true,
  client_msg_id: '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b',
};
const quick = {
  id: 1577,
  kind: 'quick_reply',
  body: 'on_my_way',
  quick_reply_code: 'on_my_way',
  removed: false,
  created_at: '2026-12-15T17:10:00+00:00',
  is_mine: false,
  client_msg_id: null,
};
const removed = {
  id: 1576,
  kind: 'text',
  body: null,
  quick_reply_code: null,
  removed: true,
  created_at: '2026-12-15T17:00:00+00:00',
  is_mine: false,
  client_msg_id: null,
};
const system = {
  id: 1575,
  kind: 'system',
  body: 'The trip was moved to 07:40.',
  quick_reply_code: null,
  removed: false,
  created_at: '2026-12-15T16:00:00+00:00',
  is_mine: false,
  client_msg_id: null,
};

describe('parseConversations', () => {
  it('reads the threads in the server order, with the other member, the trip and the last message', () => {
    expect(parseConversations([thread])).toEqual([parsedThread]);
  });

  it('reads an empty list, a thread with no message yet, and a thread whose other member is hidden', () => {
    expect(parseConversations([])).toEqual([]);
    const quiet = {
      ...thread,
      last_message: null,
      unread_count: 0,
      other_member: null,
      state: 'read_only',
    };
    expect(parseConversations([quiet])).toEqual([
      { ...parsedThread, lastMessage: null, unreadCount: 0, otherMember: null, state: 'read_only' },
    ]);
  });

  it('reads a removed last message with no excerpt and no code, and a quick reply by its code', () => {
    const gone = { ...thread.last_message, excerpt: null, removed: true };
    expect(parseConversations([{ ...thread, last_message: gone }])?.[0]?.lastMessage).toEqual({
      ...parsedThread.lastMessage,
      excerpt: null,
      removed: true,
    });
    const said = {
      ...thread.last_message,
      kind: 'quick_reply',
      excerpt: 'at_pickup',
      quick_reply_code: 'at_pickup',
      is_mine: true,
    };
    expect(parseConversations([{ ...thread, last_message: said }])?.[0]?.lastMessage).toEqual({
      ...parsedThread.lastMessage,
      kind: 'quick_reply',
      excerpt: 'at_pickup',
      quickReplyCode: 'at_pickup',
      mine: true,
    });
  });

  it('keeps no key the app does not use: no closed_reason, legal_hold, faculty or role of the other member', () => {
    const extra = {
      ...thread,
      closed_reason: 'moderation',
      legal_hold: true,
      other_member: {
        ...thread.other_member,
        faculty: 'ESIB',
        role: 'teacher',
        email: 'karim@usj.test',
      },
    };
    expect(parseConversations([extra])).toEqual([parsedThread]);
  });

  it.each([
    ['not an array', thread],
    ['an unknown state', [{ ...thread, state: 'closed' }]],
    ['an unknown role', [{ ...thread, role: 'admin' }]],
    ['a negative unread count', [{ ...thread, unread_count: -1 }]],
    ['a malformed id', [{ ...thread, id: 'not-a-uuid' }]],
    [
      'a hard-coded campus code',
      [{ ...thread, trip: { ...thread.trip, campus: { ...thread.trip.campus, code: 'cst;' } } }],
    ],
    [
      'an unknown direction',
      [{ ...thread, trip: { ...thread.trip, direction: 'campus_to_campus' } }],
    ],
    ['a date with no offset', [{ ...thread, opened_at: '2026-12-15T09:00:00' }]],
    ['an empty name', [{ ...thread, other_member: { ...thread.other_member, first_name: '' } }]],
    [
      'verified as a string',
      [{ ...thread, other_member: { ...thread.other_member, verified: 'true' } }],
    ],
    [
      'a removed message with an excerpt',
      [{ ...thread, last_message: { ...thread.last_message, removed: true } }],
    ],
    [
      'an unknown quick reply',
      [
        {
          ...thread,
          last_message: {
            ...thread.last_message,
            kind: 'quick_reply',
            quick_reply_code: 'call_me',
          },
        },
      ],
    ],
    ['a missing trip', [{ ...thread, trip: null }]],
  ])('is null for %s', (_name, answer) => {
    expect(parseConversations(answer)).toBeNull();
  });
});

describe('parseMessagePage', () => {
  const page = { conversation: thread, messages: [text, quick, removed, system], has_more: true };

  it('reads the header and the messages, newest first, with has_more', () => {
    expect(parseMessagePage(page)).toEqual({
      conversation: parsedThread,
      messages: [
        {
          id: 1578,
          kind: 'text',
          body: 'Leaving now.',
          quickReplyCode: null,
          removed: false,
          createdAt: '2026-12-15T17:12:00.123456+00:00',
          mine: true,
          clientMsgId: '3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b',
        },
        {
          id: 1577,
          kind: 'quick_reply',
          body: null,
          quickReplyCode: 'on_my_way',
          removed: false,
          createdAt: '2026-12-15T17:10:00+00:00',
          mine: false,
          clientMsgId: null,
        },
        {
          id: 1576,
          kind: 'text',
          body: null,
          quickReplyCode: null,
          removed: true,
          createdAt: '2026-12-15T17:00:00+00:00',
          mine: false,
          clientMsgId: null,
        },
        {
          id: 1575,
          kind: 'system',
          body: 'The trip was moved to 07:40.',
          quickReplyCode: null,
          removed: false,
          createdAt: '2026-12-15T16:00:00+00:00',
          mine: false,
          clientMsgId: null,
        },
      ],
      hasMore: true,
    });
  });

  it('reads a page with no message', () => {
    expect(parseMessagePage({ ...page, messages: [], has_more: false })).toEqual({
      conversation: parsedThread,
      messages: [],
      hasMore: false,
    });
  });

  it("never keeps the other member's client_msg_id, even if the server sent one", () => {
    const theirs = { ...quick, client_msg_id: '8a9b0c1d-2e3f-4a5b-9c6d-7e8f9a0b1c2d' };
    expect(parseMessagePage({ ...page, messages: [theirs] })?.messages[0]?.clientMsgId).toBeNull();
  });

  it('reads a body of 1,000 code points that is longer in UTF-16 units', () => {
    const body = '😀'.repeat(1000);
    expect(parseMessagePage({ ...page, messages: [{ ...text, body }] })?.messages[0]?.body).toBe(
      body,
    );
  });

  it.each([
    ['a body over 1,000 code points', { ...text, body: 'a'.repeat(1001) }],
    ['a body of 1,001 astral code points', { ...text, body: '😀'.repeat(1001) }],
    ['an empty body', { ...text, body: '' }],
    ['a removed message with a body', { ...removed, body: 'kept' }],
    [
      'a removed message with a code',
      { ...removed, kind: 'quick_reply', quick_reply_code: 'at_pickup' },
    ],
    ['a text message with a code', { ...text, quick_reply_code: 'at_pickup' }],
    ['a quick reply with no code', { ...quick, quick_reply_code: null }],
    ['a text message with no body', { ...text, body: null }],
    ['a system message of mine', { ...system, is_mine: true }],
    ['an id that is not a whole number', { ...text, id: 15.5 }],
    ['an id of zero', { ...text, id: 0 }],
    ['an id past the safe integers', { ...text, id: 2 ** 53 }],
    ['an id as a string', { ...text, id: '1578' }],
    ['an unknown kind', { ...text, kind: 'image' }],
  ])('is null for %s', (_name, message) => {
    expect(parseMessagePage({ ...page, messages: [message] })).toBeNull();
  });

  it('is null for more than 100 messages, a missing header, or a has_more that is not a boolean', () => {
    expect(
      parseMessagePage({ ...page, messages: Array.from({ length: 101 }, () => text) }),
    ).toBeNull();
    expect(parseMessagePage({ messages: [], has_more: false })).toBeNull();
    expect(parseMessagePage({ ...page, has_more: 'no' })).toBeNull();
  });
});

describe('parseSentMessage', () => {
  it('reads the stored message id and time', () => {
    expect(parseSentMessage({ message_id: 1579, created_at: '2026-12-15T17:13:00+00:00' })).toEqual(
      {
        messageId: 1579,
        createdAt: '2026-12-15T17:13:00+00:00',
      },
    );
  });

  it('is null for a malformed answer', () => {
    expect(
      parseSentMessage({ message_id: '1579', created_at: '2026-12-15T17:13:00+00:00' }),
    ).toBeNull();
    expect(parseSentMessage({ message_id: 1579 })).toBeNull();
    expect(parseSentMessage(null)).toBeNull();
  });
});

describe('parseConversationRead', () => {
  it('reads the marker', () => {
    expect(parseConversationRead({ read_at: '2026-12-15T17:12:00.123456+00:00' })).toEqual({
      readAt: '2026-12-15T17:12:00.123456+00:00',
    });
  });

  it('is null for a malformed answer', () => {
    expect(parseConversationRead({ read_at: null })).toBeNull();
    expect(parseConversationRead({})).toBeNull();
  });
});

describe('parseMessageCreated', () => {
  it("reads the message id of a message.created broadcast's payload", () => {
    expect(parseMessageCreated({ message_id: 1579 })).toEqual({ messageId: 1579 });
  });

  it("lets through Realtime's own id, as delivered, and drops it", () => {
    expect(
      parseMessageCreated({ id: '0f5c1a2e-7b3d-4e8a-9c6b-2d4f6a8c0e1b', message_id: 1579 }),
    ).toEqual({ messageId: 1579 });
  });

  it('still refuses an id that is not a UUID, and any other extra field beside the id', () => {
    for (const id of ['', 'abc', 1, null, { x: 1 }]) {
      expect(parseMessageCreated({ id, message_id: 1579 })).toBeNull();
    }
    expect(
      parseMessageCreated({
        id: '0f5c1a2e-7b3d-4e8a-9c6b-2d4f6a8c0e1b',
        message_id: 1579,
        body: 'hello',
      }),
    ).toBeNull();
  });

  it('is null for anything else: another key, a body, a string, zero or a fraction', () => {
    expect(parseMessageCreated({ message_id: 1579, body: 'hello' })).toBeNull();
    expect(parseMessageCreated({ message_id: '1579' })).toBeNull();
    expect(parseMessageCreated({ message_id: 0 })).toBeNull();
    expect(parseMessageCreated({ message_id: 1.5 })).toBeNull();
    expect(parseMessageCreated({})).toBeNull();
    expect(parseMessageCreated(null)).toBeNull();
  });
});
