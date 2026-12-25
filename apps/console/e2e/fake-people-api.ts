// A stand-in for the staff API behind the console's Members and Staff pages (design 06 §9.5, §9.6): an in-memory
// state with the server's rules in the places a spec checks. Fictitious data only (09 §4.6).
import type { Page } from '@playwright/test';
import { bootAnswer, ok, refuse, serveRpc, type Answer, type Call } from './rpc-stub';

const AT = '2026-12-22T08:00:00+00:00';
export const LINA = { user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b', display_name: 'Lina Fares' };
export const MAYA = {
  user_id: '3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
  display_name: 'Maya Khoury',
};
export const OMAR = {
  user_id: '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e',
  display_name: 'Omar Haddad',
};
export const MAYA_EMAIL = 'maya.khoury@usj.test';
export const MAYA_REPORT = 'b2222222-2222-4222-8222-222222222222';
export const PAST_REASON = 'Late twice without telling the driver.';

interface Member {
  user_id: string;
  display_name: string;
  email: string;
  roles: string[];
}

export interface FakePeopleApi {
  calls: Call[];
  /** The roles a member holds now. */
  roles(userId: string): string[];
}

export const SUSPENSION_ID = 'd3333333-3333-4333-8333-333333333333';
export const SUSPENDED_UNTIL = '2026-12-30T10:00:00+00:00';

export async function fakePeopleApi(
  page: Page,
  roles: ('moderator' | 'admin')[],
): Promise<FakePeopleApi> {
  const members: Member[] = [
    { ...LINA, email: 'lina.fares@usj.test', roles: ['admin'] },
    { ...MAYA, email: MAYA_EMAIL, roles: [] },
    { ...OMAR, email: 'omar.haddad@usj.test', roles: ['moderator'] },
  ];
  const admin = roles.includes('admin');
  const find = (id: unknown) => members.find((m) => m.user_id === id);

  // The suspensions standing now, by member; the account state shown everywhere comes from this.
  const standing = new Map<string, { actionId: string; until: string }>();
  const statusOf = (id: string) => (standing.has(id) ? 'suspended' : 'active');

  const detail = (m: Member) => ({
    user_id: m.user_id,
    display_name: m.display_name,
    faculty: null,
    account_status: statusOf(m.user_id),
    suspended_until: standing.get(m.user_id)?.until ?? null,
    active_action_id: standing.get(m.user_id)?.actionId ?? null,
    member_since: '2026-10-05',
    last_sign_in: '2026-12-22',
    verified: true,
    verified_on: '2026-11-09',
    attestations: {
      age_18_plus: '2026-10-05',
      driving: null,
      charter: { version: 'v1', on: '2026-10-05' },
    },
    reports: {
      received: 0,
      filed: 1,
      received_recent: [],
      filed_recent: [
        { id: MAYA_REPORT, category: 'asked_for_cash_or_fare', status: 'open', created_at: AT },
      ],
    },
    sanctions: [
      {
        id: 'c3333333-3333-4333-8333-333333333333',
        action: 'warn',
        suspend_days: null,
        starts_at: '2026-11-20T10:00:00+00:00',
        ends_at: null,
        created_at: '2026-11-20T10:00:00+00:00',
        lifts_action_id: null,
        lifted: false,
        actor: LINA,
        reason: PAST_REASON,
      },
    ],
    reliability: { window_months: 12, no_shows: 1, late_cancellations: 2, late_arrivals: 0 },
    blocks: { system_cancellations: 0 },
    staff_roles: m.roles,
    // Only an admin's answer carries the e-mail (06 §9.5).
    ...(admin ? { email: m.email } : {}),
  });

  function answer(name: string, args: Record<string, unknown>): Answer {
    const boot = bootAnswer(name, { ...LINA, roles });
    if (boot !== undefined) return boot;
    switch (name) {
      case 'admin_search_users': {
        const query = String(args['p_query']).toLowerCase();
        const rows = members
          .filter((m) =>
            args['p_mode'] === 'email'
              ? m.email === query
              : m.display_name.toLowerCase().includes(query),
          )
          .map((m) => ({
            user_id: m.user_id,
            display_name: m.display_name,
            account_status: statusOf(m.user_id),
            staff_roles: m.roles,
            member_since: '2026-10',
          }));
        return ok({ rows, more_results: false });
      }
      case 'admin_get_user': {
        const member = find(args['p_user_id']);
        return member === undefined ? refuse('not_found', 404) : ok(detail(member));
      }
      case 'admin_preview_sanction':
        return ok({
          trips_cancelled: 0,
          bookings_cancelled: 0,
          passengers_affected: 0,
          series_affected: 0,
          held_amount_returned_minor: 0,
          suggested: 'warn',
        });
      case 'admin_apply_sanction': {
        const member = find(args['p_user_id']);
        const action = String(args['p_action']);
        if (member === undefined) return refuse('not_found', 404);
        // The console always sends the category the member is shown (S0-82); the server requires it from the next
        // release (design 03), so this stand-in already refuses a suspension without one.
        if (action.startsWith('suspend_') && typeof args['p_reason_code'] !== 'string') {
          return refuse('invalid_input', 400);
        }
        const until = action.startsWith('suspend_') ? SUSPENDED_UNTIL : null;
        if (until !== null) standing.set(member.user_id, { actionId: SUSPENSION_ID, until });
        return ok({
          action_id: SUSPENSION_ID,
          action,
          ends_at: until,
          status: statusOf(member.user_id),
          trips_cancelled: 0,
          bookings_cancelled: 0,
          reports_actioned: 0,
        });
      }
      case 'admin_lift_sanction': {
        const held = [...standing].find(
          ([, value]) => value.actionId === args['p_moderation_action_id'],
        );
        if (held === undefined) return refuse('invalid_state', 409);
        standing.delete(held[0]);
        return ok({
          action_id: 'e4444444-4444-4444-8444-444444444444',
          lifts_action_id: held[1].actionId,
          status: 'active',
          suspended_until: null,
        });
      }
      case 'admin_list_staff':
        if (!admin) return refuse('forbidden', 403);
        return ok(
          members
            .filter((m) => m.roles.length > 0)
            .map((m) => ({
              user_id: m.user_id,
              display_name: m.display_name,
              account_status: statusOf(m.user_id),
              roles: m.roles.map((role) => ({ role, granted_at: AT, granted_by: LINA })),
              last_sign_in_at: AT,
              mfa_enrolled: true,
            })),
        );
      case 'admin_grant_role':
      case 'admin_revoke_role': {
        if (!admin) return refuse('forbidden', 403);
        const member = find(args['p_user_id']);
        const role = String(args['p_role']);
        if (name === 'admin_grant_role') {
          if (member === undefined) return refuse('not_found', 404);
          if (member.user_id === LINA.user_id) return refuse('self_action_forbidden', 403);
          if (member.roles.includes(role)) return refuse('already_has_role', 409);
          member.roles.push(role);
          return ok({ user_id: member.user_id, role, granted_at: AT });
        }
        // The server's order for a revoke: the role is held, then the last admin, then oneself.
        if (member === undefined || !member.roles.includes(role))
          return refuse('invalid_state', 409);
        if (role === 'admin' && members.filter((m) => m.roles.includes('admin')).length === 1)
          return refuse('last_admin', 409);
        if (member.user_id === LINA.user_id) return refuse('self_action_forbidden', 403);
        member.roles = member.roles.filter((held) => held !== role);
        return ok({ user_id: member.user_id, role });
      }
      default:
        return refuse('not_found', 404);
    }
  }

  const calls = await serveRpc(page, answer);
  return { calls, roles: (userId) => [...(find(userId)?.roles ?? [])] };
}
