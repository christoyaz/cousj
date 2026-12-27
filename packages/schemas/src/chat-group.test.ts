// The trip group chat's answers (B92; 05 M71; 03 §4.8): list_group_conversations' groups, list_group_messages'
// page and the roster_changed event on a member's user: topic.
import { describe, expect, it } from 'vitest';
import { parseGroupConversations, parseGroupMessagePage, parseGroupRosterChanged } from './chat.ts';

const person = {
  id: '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d',
  first_name: 'Karim',
  last_name: 'Haddad',
  verified: true,
};
const parsedPerson = { id: person.id, firstName: 'Karim', lastName: 'Haddad', verified: true };
const group = {
  id: '5d1e2f3a-4b5c-4d6e-8f7a-9b0c1d2e3f4a',
  kind: 'trip_group',
  role: 'passenger',
  trip: {
    id: '0b7e4c1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d',
    status: 'scheduled',
    direction: 'to_campus',
    campus: { id: '9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d', code: 'CST', short_name: 'Sciences' },
    departure_at: '2026-12-28T05:30:00+00:00',
    seats_left: 1,
  },
  topic_key: '00000000-0000-4000-8000-0000000000d1',
  members: [person],
  last_message: {
    kind: 'text',
    excerpt: 'See you',
    quick_reply_code: null,
    removed: false,
    at: '2026-12-27T17:12:00.123456+00:00',
    is_mine: false,
    sender: person,
  },
  unread_count: 2,
  state: 'open',
  opened_at: '2026-12-27T09:00:00+00:00',
  read_only_at: '2027-01-04T06:15:00+00:00',
  purge_after: '2027-02-03T06:15:00+00:00',
};
const message = {
  id: 4,
  kind: 'text',
  body: 'See you',
  quick_reply_code: null,
  removed: false,
  created_at: '2026-12-27T17:12:00+00:00',
  is_mine: false,
  sender: person,
  client_msg_id: null,
};

describe('parseGroupConversations', () => {
  it('keeps the members, the sender of the last line and the topic key', () => {
    const [parsed] = parseGroupConversations([group]) ?? [];
    expect(parsed).toMatchObject({
      id: group.id,
      role: 'passenger',
      topicKey: group.topic_key,
      members: [parsedPerson],
      unreadCount: 2,
      state: 'open',
      lastMessage: { excerpt: 'See you', sender: parsedPerson },
      trip: { departureAt: group.trip.departure_at, campus: { code: 'CST' } },
    });
  });
  it('refuses a thread of another kind or without a topic key', () => {
    expect(parseGroupConversations([{ ...group, kind: 'direct' }])).toBeNull();
    expect(parseGroupConversations([{ ...group, topic_key: null }])).toBeNull();
    expect(parseGroupConversations([])).toEqual([]);
  });
});

describe('parseGroupMessagePage', () => {
  it('keeps each line’s sender, null when hidden', () => {
    const parsed = parseGroupMessagePage({
      conversation: { ...group, last_message: null },
      messages: [message, { ...message, id: 3, sender: null }],
      has_more: false,
    });
    expect(parsed?.messages.map((m) => m.sender)).toEqual([parsedPerson, null]);
    expect(parsed?.conversation.topicKey).toBe(group.topic_key);
  });

  it('refuses a system line said to be mine, as the 1:1 parser does', () => {
    const line = { ...message, kind: 'system', is_mine: true, sender: null };
    const page = {
      conversation: { ...group, last_message: null },
      messages: [line],
      has_more: false,
    };
    expect(parseGroupMessagePage(page)).toBeNull();
  });
});

describe('parseGroupRosterChanged', () => {
  it('reads the conversation id and nothing else', () => {
    expect(parseGroupRosterChanged({ id: person.id, conversation_id: group.id })).toEqual({
      conversationId: group.id,
    });
    expect(parseGroupRosterChanged({ conversation_id: group.id, member_id: person.id })).toBeNull();
  });
});
