// The Chats tab's rows from list_conversations' threads (B35 part 3b; 05 M14, S0-119). Pure: the screen gives
// its `t`, nothing here reads a clock or the server. A thread is Active while its state is `open` and Past
// once it is `read_only`; each section keeps the server's order (newest first) and a section with no row is
// not drawn. The row shows the other member's full name (05 §4.3 Names), the last message in the sender's
// words (a quick reply is written for the side that sent it: mine is my side of the ride, theirs the other),
// a removed message as the app's own line (never its text), and a thread nobody has written in as its own
// line, timed at its opening. A thread whose other member is hidden by a block, a sanction or a deletion
// (`other_member` null, 02 §7.1) has no name to show and is left out.
import type { Conversation, GroupConversation } from '@cousj/schemas';
import { formatWeekday } from '../../lib/time';
import { quickReplyKey, type RideSide } from './quick-replies';
import { type AvatarPhoto } from '../../ui';

export interface ChatRow {
  id: string;
  name: string;
  verified: boolean;
  /** The other member's photo, when the read says there is one (X1). */
  photo?: AvatarPhoto;
  /** The time of the last message; of the opening when there is none. */
  at: Date;
  message: string;
  mine: boolean;
  unreadCount: number;
  readOnly: boolean;
  /** A trip group (B92): the others' full names, for its stacked initials. */
  people?: readonly string[];
}

export interface ChatSection {
  kind: 'active' | 'past';
  rows: readonly ChatRow[];
}

type Translate = (key: string, params?: Record<string, unknown>) => string;

const OTHER_SIDE: Record<RideSide, RideSide> = { driver: 'passenger', passenger: 'driver' };

function messageText(thread: Conversation, t: Translate): string {
  const last = thread.lastMessage;
  if (last === null) return t('chats.row.noMessages');
  if (last.removed) return t('chats.row.removed');
  if (last.quickReplyCode !== null) {
    return t(quickReplyKey(last.quickReplyCode, last.mine ? thread.role : OTHER_SIDE[thread.role]));
  }
  return last.excerpt ?? '';
}

function toRow(thread: Conversation, t: Translate): ChatRow | null {
  const other = thread.otherMember;
  if (other === null) return null;
  return {
    id: thread.id,
    name: `${other.firstName} ${other.lastName}`,
    verified: other.verified,
    ...(other.hasPhoto === true ? { photo: { memberId: other.id } } : {}),
    at: new Date(thread.lastMessage?.at ?? thread.openedAt),
    message: messageText(thread, t),
    // A removed message is the app's own line, not mine to own: no "You: ".
    mine: !(thread.lastMessage?.removed ?? true) && thread.lastMessage?.mine === true,
    unreadCount: thread.unreadCount,
    readOnly: thread.state === 'read_only',
  };
}

/** "Monday's ride · 4 people" (05 M71): the trip's weekday in Beirut, and everyone in the group with me. */
export function groupTitle(group: GroupConversation, t: Translate): string {
  return t('chats.group.title', {
    day: formatWeekday(new Date(group.trip.departureAt), 'long'),
    count: group.members.length + 1,
  });
}

export const fullName = (person: { firstName: string; lastName: string }): string =>
  `${person.firstName} ${person.lastName}`;

function groupText(group: GroupConversation, t: Translate): string {
  const last = group.lastMessage;
  if (last === null) return t('chats.row.noMessages');
  if (last.removed) return t('chats.row.removed');
  // Only "at the pickup" reads differently by side, and a passenger is not told which sender drives.
  const message =
    last.quickReplyCode === null
      ? (last.excerpt ?? '')
      : t(quickReplyKey(last.quickReplyCode, last.mine ? group.role : 'passenger'));
  return last.mine || last.sender === null
    ? message
    : t('chats.row.fromOther', { name: fullName(last.sender), message });
}

function toGroupRow(group: GroupConversation, t: Translate): ChatRow {
  return {
    id: group.id,
    name: groupTitle(group, t),
    verified: false,
    at: new Date(group.lastMessage?.at ?? group.openedAt),
    message: groupText(group, t),
    mine: !(group.lastMessage?.removed ?? true) && group.lastMessage?.mine === true,
    unreadCount: group.unreadCount,
    readOnly: group.state === 'read_only',
    people: group.members.map(fullName),
  };
}

/** Two lists, each newest first, as one: neither's own order changes. */
function merge(a: readonly ChatRow[], b: readonly ChatRow[]): ChatRow[] {
  const merged: ChatRow[] = [];
  let next = 0;
  for (const row of a) {
    for (let other = b[next]; other !== undefined && other.at > row.at; other = b[next]) {
      merged.push(other);
      next += 1;
    }
    merged.push(row);
  }
  return [...merged, ...b.slice(next)];
}

/** Active then Past, each in the order given; a section with no row is left out. */
export function chatSections(
  threads: readonly Conversation[],
  t: Translate,
  groups: readonly GroupConversation[] = [],
): ChatSection[] {
  const direct = threads.flatMap((thread) => toRow(thread, t) ?? []);
  const grouped = groups.map((group) => toGroupRow(group, t));
  const rows = [false, true].flatMap((past) =>
    merge(
      direct.filter((row) => row.readOnly === past),
      grouped.filter((row) => row.readOnly === past),
    ),
  );
  const active = rows.filter((row) => !row.readOnly);
  const past = rows.filter((row) => row.readOnly);
  return [
    ...(active.length > 0 ? [{ kind: 'active' as const, rows: active }] : []),
    ...(past.length > 0 ? [{ kind: 'past' as const, rows: past }] : []),
  ];
}

/** The Chats tab's badge (05 §3.3): the threads with something unread, as many as the list has rows for. */
export function unreadChatCount(conversations: readonly Conversation[]): number {
  return conversations.filter((c) => c.otherMember !== null && c.unreadCount > 0).length;
}
