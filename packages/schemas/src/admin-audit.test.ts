import { describe, expect, it } from 'vitest';
import { parseAuditList, parseEntityAudit } from './admin-audit.ts';

const ACTOR = '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f';
const AT = '2026-12-21T16:12:33.123456+00:00';

// The answers as 20261222020000_b20_entity_audit.sql builds them.
const row = {
  action: 'moderation.warn',
  at: AT,
  actor: { user_id: ACTOR, display_name: 'Lina Fares' },
  reason: 'Asked a rider for cash on the trip.',
  diff: { suggested: 'warn', reports: 1 },
};

describe('parseEntityAudit (admin_entity_audit)', () => {
  it('reads the rows in the server order with the actor named', () => {
    const rows = parseEntityAudit([row, { ...row, action: 'report.assign', reason: null }]);
    expect(rows).toEqual([
      {
        action: 'moderation.warn',
        at: AT,
        actor: { kind: 'member', id: ACTOR, displayName: 'Lina Fares' },
        reason: 'Asked a rider for cash on the trip.',
      },
      {
        action: 'report.assign',
        at: AT,
        actor: { kind: 'member', id: ACTOR, displayName: 'Lina Fares' },
        reason: null,
      },
    ]);
  });

  it('reads an empty trail', () => {
    expect(parseEntityAudit([])).toEqual([]);
  });

  it('tells the system from an actor with no profile', () => {
    const rows = parseEntityAudit([
      { ...row, actor: null },
      { ...row, actor: { user_id: null, display_name: null } },
    ]);
    expect(rows?.map((r) => r.actor)).toEqual([{ kind: 'system' }, { kind: 'deleted' }]);
  });

  it('keeps only the keys a page shows: the diff never reaches it', () => {
    const [first] = parseEntityAudit([{ ...row, id: 5, request_id: 'x', row_hash: 'y' }]) ?? [];
    expect(Object.keys(first ?? {}).sort()).toEqual(['action', 'actor', 'at', 'reason']);
  });

  it('treats a malformed answer as null', () => {
    expect(parseEntityAudit(null)).toBeNull();
    expect(parseEntityAudit({})).toBeNull();
    expect(parseEntityAudit([{ ...row, at: 'yesterday' }])).toBeNull();
    expect(parseEntityAudit([{ ...row, action: 7 }])).toBeNull();
    expect(
      parseEntityAudit([{ ...row, actor: { user_id: 'nope', display_name: 'x' } }]),
    ).toBeNull();
    expect(parseEntityAudit([{ ...row, reason: 7 }])).toBeNull();
  });
});

describe('parseAuditList', () => {
  const ROW = {
    id: 7,
    at: '2026-12-23T08:00:00+00:00',
    actor: { user_id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e', display_name: 'Joseph Chahine' },
    action: 'role.grant',
    entity: 'user',
    entity_id: 'abc',
    reason: 'duty',
    diff: { role: 'moderator' },
    withheld: false,
  };

  it('keeps each row, its diff and the next cursor', () => {
    const next = { at: ROW.at, id: 7 };
    expect(parseAuditList({ rows: [ROW], next_cursor: next })).toEqual({
      rows: [
        {
          id: 7,
          at: ROW.at,
          actor: { kind: 'member', id: ROW.actor.user_id, displayName: 'Joseph Chahine' },
          action: 'role.grant',
          entity: 'user',
          entityId: 'abc',
          reason: 'duty',
          diff: { role: 'moderator' },
        },
      ],
      nextCursor: next,
    });
  });

  it('tells a withheld row from a system one', () => {
    const rows = [
      { ...ROW, actor: null, reason: null, diff: null, withheld: true },
      { ...ROW, actor: null },
    ];
    const parsed = parseAuditList({ rows, next_cursor: null });
    expect(parsed?.rows.map((row) => row.actor.kind)).toEqual(['withheld', 'system']);
  });

  it('refuses a malformed answer', () => {
    expect(parseAuditList([ROW])).toBeNull();
    expect(parseAuditList({ rows: [{ ...ROW, id: 'x' }], next_cursor: null })).toBeNull();
  });
});
