// The chat's answers (B35; 03 §4.8; 05 M14, M42, §8; 02 §7.1, §7.2), built by 20261215120000_b35_chat_reads.sql,
// 20261215130000_b35_community_rules.sql (send_message) and 20261215100000_b35_conversation_topic.sql (the topic's
// event): list_conversations' threads, list_messages' page, send_message's stored message, mark_conversation_read's
// marker and the payload of a message.created broadcast. A malformed answer is null. What is kept is what the app
// uses: the other member is 02 §7.1's person (the full name and the boolean `verified`, no faculty, role or
// e-mail even if one were sent), the trip is what the header and the quick replies need, and no closed_reason,
// legal_hold or other member's client_msg_id is ever kept (08 AZ-9, :587). A message a moderator removed has no
// body and no code (03 §3.15): the app shows its own string. Timestamps stay ISO 8601 strings; a message id is a
// whole number (a bigint identity, below 2^53 for the life of the app).
import { z } from 'zod';

/** 05 §13.4's quick replies (messages_quick_reply_code_chk). */
export const QUICK_REPLY_CODES = [
  'at_pickup',
  'running_5_late',
  'running_10_late',
  'cant_find_you',
  'on_my_way',
  'boarded',
] as const;

export type QuickReplyCode = (typeof QUICK_REPLY_CODES)[number];

/** The message_kind enum (02 §4). */
export type MessageKind = 'text' | 'quick_reply' | 'system';

/** The other member of a thread (02 §7.1's person); null when a block, a sanction or a deletion hides them. */
export interface ChatPerson {
  id: string;
  firstName: string;
  lastName: string;
  /** The earned ✓ Verified milestone; nothing is shown when false. */
  verified: boolean;
}

/** The thread's trip, as the header (05 M42) and the quick replies (05 §13.4) use it. */
export interface ChatThreadTrip {
  id: string;
  status:
    'scheduled' | 'boarding' | 'in_progress' | 'arrived' | 'completed' | 'cancelled' | 'lapsed';
  direction: 'to_campus' | 'from_campus';
  /** From the campuses table, never hard-coded. */
  campus: { id: string; code: string; shortName: string };
  departureAt: string;
}

/** The newest message of a thread, as M14's row shows it. */
export interface LastMessage {
  kind: MessageKind;
  /** The first 120 characters of the body (a quick reply's is its code); null when removed. */
  excerpt: string | null;
  quickReplyCode: QuickReplyCode | null;
  removed: boolean;
  at: string;
  mine: boolean;
}

/** One thread as list_conversations lists it and list_messages heads its page. */
export interface Conversation {
  id: string;
  /** The caller's side of the ride: it picks the quick replies (05 §13.4). Never shown as a role. */
  role: 'driver' | 'passenger';
  otherMember: ChatPerson | null;
  trip: ChatThreadTrip;
  lastMessage: LastMessage | null;
  unreadCount: number;
  state: 'open' | 'read_only';
  openedAt: string;
  readOnlyAt: string;
  /** When the thread is deleted: "It will be deleted on …" (05 M42). */
  purgeAfter: string;
  /** The other member's read marker (the read mark of M42); null when none or when their person is hidden. */
  otherReadAt: string | null;
}

/** One message of a page. */
export interface Message {
  id: number;
  kind: MessageKind;
  /** The text of a text or system message; null for a quick reply and for a removed message. */
  body: string | null;
  quickReplyCode: QuickReplyCode | null;
  removed: boolean;
  createdAt: string;
  mine: boolean;
  /** The id the app sent with one of its own messages; always null for the other member's. */
  clientMsgId: string | null;
}

/** One page of a thread, newest first, under its header. */
export interface MessagePage {
  conversation: Conversation;
  messages: readonly Message[];
  /** More messages lie beyond the page, older for a first or `before` page, newer for an `after` page. */
  hasMore: boolean;
}

/** The message send_message stored (or the first one stored under the same client_msg_id). */
export interface SentMessage {
  messageId: number;
  createdAt: string;
}

/** The caller's read marker after mark_conversation_read. */
export interface ConversationRead {
  readAt: string;
}

/** A conversation: topic's message.created: the id of a new message of that thread, never its text. */
export interface MessageCreated {
  messageId: number;
}

const timestamp = z.iso.datetime({ offset: true });
const name = z.string().min(1);
const messageId = z.int().min(1).max(Number.MAX_SAFE_INTEGER);
const kind = z.enum(['text', 'quick_reply', 'system']);
const quickReplyCode = z.enum(QUICK_REPLY_CODES);
// messages_body_chk: 1 to 1,000 code points, which a JavaScript string counts in UTF-16 units.
const body = z
  .string()
  .min(1)
  .max(2000)
  .refine((text) => codePoints(text) <= 1000);

/** The length in code points, as char_length counts it: a pair of surrogates is one. */
function codePoints(text: string): number {
  return text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '.').length;
}

const person = z.object({
  id: z.uuid(),
  first_name: name,
  last_name: name,
  verified: z.boolean(),
});

const trip = z.object({
  id: z.uuid(),
  status: z.enum([
    'scheduled',
    'boarding',
    'in_progress',
    'arrived',
    'completed',
    'cancelled',
    'lapsed',
  ]),
  direction: z.enum(['to_campus', 'from_campus']),
  campus: z.object({
    id: z.uuid(),
    // campuses_code_chk, so a code is always safe as a key or a label.
    code: z.string().regex(/^[A-Z]{2,6}(-[A-Z]{2,4})?$/),
    short_name: name,
  }),
  departure_at: timestamp,
});

/**
 * The shape rule of a message, removed or not (messages_quick_reply_chk; 03 §3.15): a removed one has neither text
 * nor code; a quick reply has its code; a text or system message has its text and no code.
 */
function wellFormed(
  m: { kind: MessageKind; quick_reply_code: QuickReplyCode | null; removed: boolean },
  text: string | null,
): boolean {
  if (m.removed) return text === null && m.quick_reply_code === null;
  if (m.kind === 'quick_reply') return m.quick_reply_code !== null;
  return text !== null && m.quick_reply_code === null;
}

const lastMessage = z
  .object({
    kind,
    excerpt: z.string().min(1).max(240).nullable(),
    quick_reply_code: quickReplyCode.nullable(),
    removed: z.boolean(),
    at: timestamp,
    is_mine: z.boolean(),
  })
  .refine((m) => wellFormed(m, m.excerpt));

const thread = z.object({
  id: z.uuid(),
  role: z.enum(['driver', 'passenger']),
  other_member: person.nullable(),
  trip,
  last_message: lastMessage.nullable(),
  unread_count: z.int().min(0),
  state: z.enum(['open', 'read_only']),
  opened_at: timestamp,
  read_only_at: timestamp,
  purge_after: timestamp,
  other_read_at: timestamp.nullable(),
});

const message = z
  .object({
    id: messageId,
    kind,
    body: body.nullable(),
    quick_reply_code: quickReplyCode.nullable(),
    removed: z.boolean(),
    created_at: timestamp,
    is_mine: z.boolean(),
    client_msg_id: z.uuid().nullable(),
  })
  // A quick reply's stored body is its code (part 1a, D14), so its text is the code, not a body.
  .refine((m) => wellFormed(m, m.kind === 'quick_reply' ? null : m.body))
  .refine((m) => m.kind !== 'system' || !m.is_mine);

// 100 is the largest page list_messages sends (p_limit 1 to 100).
const page = z.object({
  conversation: thread,
  messages: z.array(message).max(100),
  has_more: z.boolean(),
});

const sent = z.object({ message_id: messageId, created_at: timestamp });
const read = z.object({ read_at: timestamp });
// private.broadcast's row_id: the event carries the id and nothing else, bar Realtime's own `id` (a UUID it adds to
// every broadcast it delivers), which is let through and dropped.
const created = z.strictObject({ id: z.uuid().optional(), message_id: messageId });

function toConversation(c: z.infer<typeof thread>): Conversation {
  const m = c.last_message;
  return {
    id: c.id,
    role: c.role,
    otherMember:
      c.other_member === null
        ? null
        : {
            id: c.other_member.id,
            firstName: c.other_member.first_name,
            lastName: c.other_member.last_name,
            verified: c.other_member.verified,
          },
    trip: {
      id: c.trip.id,
      status: c.trip.status,
      direction: c.trip.direction,
      campus: {
        id: c.trip.campus.id,
        code: c.trip.campus.code,
        shortName: c.trip.campus.short_name,
      },
      departureAt: c.trip.departure_at,
    },
    lastMessage:
      m === null
        ? null
        : {
            kind: m.kind,
            excerpt: m.excerpt,
            quickReplyCode: m.quick_reply_code,
            removed: m.removed,
            at: m.at,
            mine: m.is_mine,
          },
    unreadCount: c.unread_count,
    state: c.state,
    openedAt: c.opened_at,
    readOnlyAt: c.read_only_at,
    purgeAfter: c.purge_after,
    otherReadAt: c.other_read_at,
  };
}

/** The caller's threads in the server's order (open first, then newest first); an empty list is []. */
export function parseConversations(answer: unknown): readonly Conversation[] | null {
  const parsed = z.array(thread).safeParse(answer);
  return parsed.success ? parsed.data.map(toConversation) : null;
}

export function parseMessagePage(answer: unknown): MessagePage | null {
  const parsed = page.safeParse(answer);
  if (!parsed.success) return null;
  return {
    conversation: toConversation(parsed.data.conversation),
    messages: parsed.data.messages.map((m) => ({
      id: m.id,
      kind: m.kind,
      body: m.kind === 'quick_reply' ? null : m.body,
      quickReplyCode: m.quick_reply_code,
      removed: m.removed,
      createdAt: m.created_at,
      mine: m.is_mine,
      clientMsgId: m.is_mine ? m.client_msg_id : null,
    })),
    hasMore: parsed.data.has_more,
  };
}

export function parseSentMessage(answer: unknown): SentMessage | null {
  const parsed = sent.safeParse(answer);
  return parsed.success
    ? { messageId: parsed.data.message_id, createdAt: parsed.data.created_at }
    : null;
}

export function parseConversationRead(answer: unknown): ConversationRead | null {
  const parsed = read.safeParse(answer);
  return parsed.success ? { readAt: parsed.data.read_at } : null;
}

export function parseMessageCreated(payload: unknown): MessageCreated | null {
  const parsed = created.safeParse(payload);
  return parsed.success ? { messageId: parsed.data.message_id } : null;
}
