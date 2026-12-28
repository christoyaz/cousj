import { describe, expect, it } from 'vitest';
import {
  parseRemovedMessage,
  parseSecurityCancel,
  parseReportAction,
  parseReportConversation,
  parseDepartedLift,
  parseDepartedSanction,
  parsePhotoLink,
  parseRemovedContent,
  parseReportDetail,
  parseReportList,
  REPORT_CATEGORIES,
} from './admin-reports.ts';

const ID = '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e';
const TARGET = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const REPORTER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const AT = '2026-12-16T06:12:00.123456+00:00';

// The answers as 20261217225000_b40_report_reads.sql builds them.
const row = {
  id: ID,
  target_kind: 'member',
  category: 'harassment',
  source: 'chat',
  status: 'escalated',
  escalated: true,
  created_at: AT,
  target: { user_id: TARGET, display_name: 'Maya Khoury' },
  reporter: { user_id: REPORTER, display_name: 'Karim Saad' },
  assigned_to: null,
  open_on_target: 2,
};

describe('parseReportList (admin_list_reports)', () => {
  it('reads the rows in the server order with the chips and the cursor', () => {
    const list = parseReportList({ rows: [row], next_cursor: 'abc=' });
    expect(list).toEqual({
      rows: [
        {
          id: ID,
          targetKind: 'member',
          category: 'harassment',
          source: 'chat',
          status: 'escalated',
          escalated: true,
          createdAt: AT,
          target: { id: TARGET, displayName: 'Maya Khoury' },
          reporter: { id: REPORTER, displayName: 'Karim Saad' },
          assignedTo: null,
          automatic: false,
          openOnTarget: 2,
        },
      ],
      nextCursor: 'abc=',
    });
  });

  it('keeps the mark of a report the system filed itself, on the queue and on the detail', () => {
    const own = { ...row, reporter: null, automatic: true };
    expect(parseReportList({ rows: [own], next_cursor: null })?.rows[0]?.automatic).toBe(true);
    expect(parseReportDetail({ ...detail, reporter: null, automatic: true })?.automatic).toBe(true);
    expect(parseReportDetail(detail)?.automatic).toBe(false);
  });

  it('keeps a missing person as null and an empty page as no rows and no cursor', () => {
    const list = parseReportList({ rows: [{ ...row, target: null }], next_cursor: null });
    expect(list?.rows[0]?.target).toBeNull();
    expect(list?.nextCursor).toBeNull();
    expect(parseReportList({ rows: [], next_cursor: null })).toEqual({
      rows: [],
      nextCursor: null,
    });
  });

  it('reads every value of the database enum report_category, `charter` included (02 §4)', () => {
    // supabase/migrations/20261217022000_b39_charter.sql adds `charter`: a report filed with it must not blank the queue.
    const list = parseReportList({
      rows: [{ ...row, category: 'charter' }, row],
      next_cursor: null,
    });
    expect(list?.rows.map((r) => r.category)).toEqual(['charter', 'harassment']);
    expect(REPORT_CATEGORIES).toContain('charter');
  });

  it('refuses a row the table could not hold, and any answer that is not an object', () => {
    expect(parseReportList({ rows: [{ ...row, status: 'closed' }], next_cursor: null })).toBeNull();
    expect(
      parseReportList({ rows: [{ ...row, category: 'not_a_category' }], next_cursor: null }),
    ).toBeNull();
    expect(
      parseReportList({ rows: [{ ...row, open_on_target: 2.5 }], next_cursor: null }),
    ).toBeNull();
    expect(parseReportList({ rows: [row], next_cursor: 7 })).toBeNull();
    expect(
      parseReportList({ rows: [{ ...row, created_at: '2026-12-16T06:12:00' }], next_cursor: null }),
    ).toBeNull();
    expect(
      parseReportList({ rows: [{ ...row, open_on_target: -1 }], next_cursor: null }),
    ).toBeNull();
    expect(parseReportList([row])).toBeNull();
    expect(parseReportList(null)).toBeNull();
  });

  it('drops a key the console does not show (an e-mail, a note, a coordinate)', () => {
    const list = parseReportList({
      rows: [{ ...row, email: 'x@usj.test', note: 'secret', lat: 33.9, lng: 35.5 }],
      next_cursor: null,
    });
    expect(JSON.stringify(list)).not.toMatch(/usj\.test|secret|33\.9|35\.5/);
  });
});

const detail = {
  ...row,
  note: 'He kept messaging me.',
  resolution_reason: null,
  updated_at: AT,
  closed_at: null,
  has_conversation: true,
  trip_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
  evidence: {
    schema: 1,
    captured_at: AT,
    target: { user_id: TARGET, display_name: 'Maya Khoury', faculty: null },
    trip: {
      trip_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
      direction: 'to_campus',
      departure_at: AT,
      status: 'completed',
      notes: null,
      stops: [
        { seq: 1, label: 'Driver departure', lat: 33.9, lng: 35.5 },
        { seq: 2, label: 'CST Mar Roukoz' },
      ],
    },
    // messages.id is a bigint, so the snapshot (jsonb_build_object in create_report) holds it as a JSON number.
    messages: [{ id: 42, sender: 'target', sent_at: AT, body: '<b>hello</b>' }],
    request_note: null,
    photo_path: 'reports/abc.jpg',
    rating: null,
  },
  target_history: {
    account_status: 'active',
    reports_received_12m: 3,
    blocking_cancellations: 1,
    sanctions: [
      { action: 'warn', suspend_days: null, starts_at: AT, ends_at: null, lifted: false },
    ],
  },
  related: [{ id: REPORTER, category: 'spam', status: 'open', created_at: AT }],
};

describe('parseReportDetail (admin_get_report)', () => {
  it('says whether the snapshot kept a photo, never its name', () => {
    const kept = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f/0a000000-0000-4000-8000-000000000001.jpg';
    const report = parseReportDetail({
      ...detail,
      evidence: { ...detail.evidence, photo_path: kept },
    });
    expect(report?.evidence?.hasPhoto).toBe(true);
    expect(JSON.stringify(report)).not.toContain('.jpg');
    for (const photo_path of [null, undefined]) {
      const none = parseReportDetail({ ...detail, evidence: { ...detail.evidence, photo_path } });
      expect(none?.evidence?.hasPhoto).toBe(false);
    }
  });

  it('reads a photo link and a removal', () => {
    const link = { url: 'https://api.test/x?token=a', expires_at: AT, cache_key: 'a/b.jpg' };
    expect(parsePhotoLink(link)).toEqual({ url: link.url });
    expect(parsePhotoLink({ ...link, url: 'javascript:alert(1)' })).toBeNull();
    expect(parseRemovedContent({ action_id: detail.id })).toEqual({ actionId: detail.id });
    expect(parseRemovedContent({})).toBeNull();
  });

  it('reads the report, its evidence snapshot, the history and the related reports', () => {
    const report = parseReportDetail(detail);
    expect(report).toMatchObject({
      id: ID,
      note: 'He kept messaging me.',
      hasConversation: true,
      assignedTo: null,
      targetHistory: { accountStatus: 'active', reportsReceived12m: 3, blockingCancellations: 1 },
      related: [{ id: REPORTER, category: 'spam', status: 'open', createdAt: AT }],
    });
    expect(report?.targetHistory.sanctions).toEqual([
      { action: 'warn', suspendDays: null, startsAt: AT, endsAt: null, lifted: false },
    ]);
    expect(report?.evidence?.messages).toEqual([
      { id: '42', sender: 'target', sentAt: AT, body: '<b>hello</b>' },
    ]);
    expect(report?.evidence?.trip?.stops).toEqual([
      { seq: 1, label: 'Driver departure' },
      { seq: 2, label: 'CST Mar Roukoz' },
    ]);
  });

  it('never carries a coordinate or the photo path, whatever the snapshot holds', () => {
    expect(JSON.stringify(parseReportDetail(detail))).not.toMatch(
      /33\.9|35\.5|"lat"|"lng"|abc\.jpg/,
    );
  });

  it('shows a report whose snapshot is not schema 1 without the snapshot', () => {
    const report = parseReportDetail({ ...detail, evidence: { schema: 2, anything: true } });
    expect(report?.id).toBe(ID);
    expect(report?.evidence).toBeNull();
    expect(parseReportDetail({ ...detail, evidence: null })?.evidence).toBeNull();
  });

  it('refuses a detail with an unknown status or one that is not an object', () => {
    expect(parseReportDetail({ ...detail, status: 'closed' })).toBeNull();
    expect(parseReportDetail({ ...detail, target_history: null })).toBeNull();
    expect(parseReportDetail('x')).toBeNull();
  });
});

const action = {
  id: ID,
  status: 'in_review',
  escalated: false,
  closed_at: null,
  updated_at: AT,
  assigned_to: { user_id: REPORTER, display_name: 'Lina Fares' },
};

describe('parseReportAction (the four report actions answer)', () => {
  it('reads the report as the action left it', () => {
    expect(parseReportAction(action)).toEqual({
      id: ID,
      status: 'in_review',
      escalated: false,
      closedAt: null,
      updatedAt: AT,
      assignedTo: { id: REPORTER, displayName: 'Lina Fares' },
    });
  });

  it('keeps a released report with no assignee and a closed one with its time', () => {
    const closed = parseReportAction({
      ...action,
      status: 'dismissed',
      closed_at: AT,
      assigned_to: null,
    });
    expect(closed).toMatchObject({ status: 'dismissed', closedAt: AT, assignedTo: null });
  });

  it('keeps only the DTO keys, at both levels', () => {
    const wide = {
      ...action,
      email: 'x@example.test',
      origin_lat: 33.9,
      assigned_to: { ...action.assigned_to, email: 'y@example.test', lat: 33.9 },
    };
    expect(parseReportAction(wide)).toEqual(parseReportAction(action));
    expect(Object.keys(parseReportAction(wide) ?? {}).sort()).toEqual([
      'assignedTo',
      'closedAt',
      'escalated',
      'id',
      'status',
      'updatedAt',
    ]);
  });

  it('is null for an unknown status or a missing key', () => {
    expect(parseReportAction({ ...action, status: 'banned' })).toBeNull();
    expect(parseReportAction({ ...action, escalated: undefined })).toBeNull();
    expect(parseReportAction(null)).toBeNull();
  });
});

describe('the report conversation', () => {
  const message = {
    id: 41,
    sender: 'target',
    kind: 'text',
    body: 'Fictitious line.',
    quick_reply_code: null,
    sent_at: AT,
    removed: false,
  };

  it('reads each message with its id as text, and the truncated mark', () => {
    const answer = {
      messages: [message, { ...message, id: 42, sender: 'system', removed: true }],
      truncated: true,
    };
    expect(parseReportConversation(answer)).toEqual({
      messages: [
        {
          id: '41',
          sender: 'target',
          body: 'Fictitious line.',
          quickReply: null,
          sentAt: AT,
          removed: false,
        },
        {
          id: '42',
          sender: 'system',
          body: 'Fictitious line.',
          quickReply: null,
          sentAt: AT,
          removed: true,
        },
      ],
      truncated: true,
    });
  });

  it('refuses a malformed conversation whole', () => {
    expect(
      parseReportConversation({ messages: [{ ...message, sender: 'x' }], truncated: false }),
    ).toBeNull();
    expect(parseReportConversation({ messages: [message] })).toBeNull();
  });

  it('reads what a removal answers', () => {
    expect(parseRemovedMessage({ action_id: ID, message_id: 41 })).toEqual({
      actionId: ID,
      messageId: '41',
    });
    expect(parseRemovedMessage({ action_id: ID })).toBeNull();
  });
});

describe('a safety cancel', () => {
  it('reads what was cancelled', () => {
    expect(
      parseSecurityCancel({
        action_id: ID,
        trips_cancelled: 2,
        bookings_cancelled: 3,
        requests_cancelled: 1,
      }),
    ).toEqual({ actionId: ID, tripsCancelled: 2, bookingsCancelled: 3, requestsCancelled: 1 });
    expect(parseSecurityCancel({ action_id: ID })).toBeNull();
  });
});

describe('a report about a deleted member (B40)', () => {
  it('reads whether a code waits and whether a ban is in force; a member who is here has none', () => {
    expect(parseReportDetail(detail)?.departed).toBeNull();
    const departed = { code_waiting: true, ban_in_force: false };
    expect(parseReportDetail({ ...detail, target: null, departed })?.departed).toEqual({
      codeWaiting: true,
      banInForce: false,
    });
    expect(parseReportDetail({ ...detail, departed: { code_waiting: 'yes' } })).toBeNull();
  });

  it('reads the two answers', () => {
    expect(parseDepartedSanction({ report_id: detail.id, action: 'warn', ends_at: null })).toEqual({
      reportId: detail.id,
      action: 'warn',
      endsAt: null,
    });
    expect(parseDepartedLift({ report_id: detail.id, still_banned: true })).toEqual({
      reportId: detail.id,
      stillBanned: true,
    });
    expect(parseDepartedLift({ report_id: detail.id })).toBeNull();
  });
});
