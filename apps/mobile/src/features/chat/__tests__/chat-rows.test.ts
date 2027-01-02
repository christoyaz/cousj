// The Chats tab's rows from list_conversations' threads (B35 part 3b; 05 M14, S0-119): the full name, the last
// message in the sender's words (a quick reply written for the side that sent it), "Active" then "Past" in the
// server's order, the time of the last message (or of the opening when nothing was said yet).
import type { Conversation } from '@cousj/schemas';
import { chatSections, unreadChatCount } from '../chat-rows';

const t = (key: string, params?: Record<string, unknown>) =>
  params === undefined ? key : `${key}${JSON.stringify(params)}`;

const base: Conversation = {
  id: '3a000000-0000-4000-8000-000000000001',
  role: 'passenger',
  otherMember: {
    id: '3a000000-0000-4000-8000-0000000000a1',
    firstName: 'Karim',
    lastName: 'Haddad',
    verified: true,
  },
  trip: {
    id: '3a000000-0000-4000-8000-0000000000b1',
    status: 'scheduled',
    direction: 'to_campus',
    campus: { id: '3a000000-0000-4000-8000-0000000000c1', code: 'CSH', shortName: 'Sciences' },
    departureAt: '2026-12-16T05:30:00+00:00',
  },
  lastMessage: {
    kind: 'text',
    excerpt: "I'll be at the bus stop",
    quickReplyCode: null,
    removed: false,
    at: '2026-12-15T05:12:00+00:00',
    mine: false,
  },
  unreadCount: 2,
  state: 'open',
  openedAt: '2026-12-14T08:00:00+00:00',
  readOnlyAt: '2026-12-17T08:00:00+00:00',
  purgeAfter: '2027-01-16T08:00:00+00:00',
  otherReadAt: null,
};
const baseLast = {
  kind: 'text',
  excerpt: "I'll be at the bus stop",
  quickReplyCode: null,
  removed: false,
  at: '2026-12-15T05:12:00+00:00',
  mine: false,
} as const;
const withLast = (last: Partial<NonNullable<Conversation['lastMessage']>>): Conversation => ({
  ...base,
  lastMessage: { ...baseLast, ...last },
});

describe('chatSections (05 M14)', () => {
  it('writes the full name, the unread count, the text and the time of the last message', () => {
    const [active] = chatSections([base], t);
    expect(active).toMatchObject({ kind: 'active' });
    expect(active?.rows[0]).toEqual({
      id: base.id,
      name: 'Karim Haddad',
      verified: true,
      at: new Date('2026-12-15T05:12:00+00:00'),
      message: "I'll be at the bus stop",
      mine: false,
      unreadCount: 2,
      readOnly: false,
    });
  });

  it('puts open threads under Active and read-only ones under Past, each in the server order', () => {
    const open2 = { ...base, id: 'b' };
    const past1 = { ...base, id: 'c', state: 'read_only' as const };
    const past2 = { ...base, id: 'd', state: 'read_only' as const };
    const sections = chatSections([base, open2, past1, past2], t);
    expect(sections.map((s) => [s.kind, s.rows.map((r) => r.id)])).toEqual([
      ['active', [base.id, 'b']],
      ['past', ['c', 'd']],
    ]);
    expect(sections[1]?.rows.every((row) => row.readOnly)).toBe(true);
  });

  it('draws no empty section', () => {
    expect(chatSections([{ ...base, state: 'read_only' }], t).map((s) => s.kind)).toEqual(['past']);
    expect(chatSections([], t)).toEqual([]);
  });

  it("writes a quick reply in the sender's words: the other member's side is the opposite of mine", () => {
    const theirs = withLast({ kind: 'quick_reply', excerpt: null, quickReplyCode: 'at_pickup' });
    // I am the passenger, so the sender is the driver: "I'm at the pickup point".
    expect(chatSections([theirs], t)[0]?.rows[0]?.message).toBe('chat.quickReply.at_pickup.driver');
    const mine = withLast({
      kind: 'quick_reply',
      excerpt: null,
      quickReplyCode: 'at_pickup',
      mine: true,
    });
    expect(chatSections([mine], t)[0]?.rows[0]).toMatchObject({
      message: 'chat.quickReply.at_pickup',
      mine: true,
    });
    const asDriver = { ...mine, role: 'driver' as const };
    expect(chatSections([asDriver], t)[0]?.rows[0]?.message).toBe(
      'chat.quickReply.at_pickup.driver',
    );
  });

  it('shows a removed message as the app own line, never its text', () => {
    const removed = withLast({ kind: 'text', excerpt: null, removed: true });
    expect(chatSections([removed], t)[0]?.rows[0]?.message).toBe('chats.row.removed');
    // Even one of mine that a moderator removed reads without "You: ".
    const mineRemoved = withLast({ kind: 'text', excerpt: null, removed: true, mine: true });
    expect(chatSections([mineRemoved], t)[0]?.rows[0]).toMatchObject({ mine: false });
  });

  it('shows a thread nobody wrote in yet with its own line, timed at the opening', () => {
    const quiet = { ...base, lastMessage: null, unreadCount: 0 };
    expect(chatSections([quiet], t)[0]?.rows[0]).toMatchObject({
      message: 'chats.row.noMessages',
      at: new Date('2026-12-14T08:00:00+00:00'),
      mine: false,
    });
  });

  it('leaves out a thread whose other member is hidden (a block, a sanction, a deletion)', () => {
    expect(chatSections([{ ...base, otherMember: null }], t)).toEqual([]);
  });
});

describe('unreadChatCount (the Chats tab badge, 05 §3.3: conversations with unread messages)', () => {
  it('counts the threads with something unread, not the messages', () => {
    const threads = [
      { ...base, id: 'a', unreadCount: 7 },
      { ...base, id: 'b', unreadCount: 0 },
      { ...base, id: 'c', unreadCount: 1, state: 'read_only' as const },
    ];
    expect(unreadChatCount(threads)).toBe(2);
  });

  it('leaves out a thread whose other member is hidden (the list has no row for it)', () => {
    expect(unreadChatCount([{ ...base, otherMember: null, unreadCount: 3 }])).toBe(0);
    expect(unreadChatCount([])).toBe(0);
  });
});

describe('a chat row’s photo (X1; review-log X1-11)', () => {
  it('names the other member only when the read says they have one', () => {
    const other = base.otherMember;
    if (other === null) throw new Error('the fixture has another member');
    const rowOf = (thread: Conversation) => chatSections([thread], t)[0]?.rows[0];
    expect(rowOf({ ...base, otherMember: { ...other, hasPhoto: true } })?.photo).toEqual({
      memberId: other.id,
    });
    expect(rowOf(base)).not.toHaveProperty('photo');
  });
});
