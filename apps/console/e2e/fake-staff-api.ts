// A stand-in for the staff API behind the console's report pages (design 06 §9.3, §13.3; demo scene DS-08), for
// specs that run before the console's sign-in exists (B19, PR 360). It answers the `rpc/*` calls of the report queue,
// the report page, its Audit trail and the Warn step from a small in-memory state, with the server's rules in the
// places a spec checks (who may take, dismiss, escalate, reopen). It never touches the local stack; the
// build's own API URL is only the host the browser is sent to, and every call to it is answered here. Fictitious
// data only (09 §4.6): fictitious members (a generated one is the reported member, never Karim or Maya).
import type { Page, Route } from '@playwright/test';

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
export const RAMI = { user_id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a', display_name: 'Rami Nasr' };
export const OTHER_MODERATOR = {
  user_id: '4f5a6b7c-8d9e-4f0a-b1c2-3d4e5f6a7b8c',
  display_name: 'Other Moderator',
};
export const SARA = { user_id: '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d', display_name: 'Sara Aoun' };

/** Text a member typed that must be drawn inert (06 §2, §13.4 XSS). */
export const MARKUP = '<img src=x onerror="document.title=\'pwned\'"> pay me cash';
/** The queue's two open reports (demo script §8.2): the seed's, older, and Maya's, just filed. */
export const SEED_REPORT = 'a1111111-1111-4111-8111-111111111111';
export const MAYA_REPORT = 'b2222222-2222-4222-8222-222222222222';

type Person = { user_id: string; display_name: string };
interface Report {
  id: string;
  category: string;
  status: string;
  created_at: string;
  target: Person;
  reporter: Person;
  assigned_to: Person | null;
  note: string;
  messages: { id: number; sender: string; sent_at: string; body: string }[];
}
interface AuditRow {
  action: string;
  at: string;
  actor: Person | null;
  reason: string | null;
  diff: Record<string, never>;
}

export interface FakeStaffApi {
  /** Every `rpc/<name>` call the console made, in order. */
  calls: { name: string; args: Record<string, unknown> }[];
  /** A report as the stand-in holds it now, for a spec to check what the console changed. */
  report(id: string): Report | undefined;
}

function makeReports(): Report[] {
  const message = (id: number, sender: string, body: string) => ({
    id,
    sender,
    sent_at: AT,
    body,
  });
  return [
    {
      id: SEED_REPORT,
      category: 'asked_for_cash_or_fare',
      status: 'open',
      created_at: '2026-12-21T09:00:00+00:00',
      target: SARA,
      reporter: OMAR,
      assigned_to: null,
      note: 'Asked me for cash on the way.',
      messages: [message(11, 'target', 'Cash is easier for me.')],
    },
    {
      id: MAYA_REPORT,
      category: 'asked_for_cash_or_fare',
      status: 'open',
      created_at: '2026-12-22T07:30:00+00:00',
      target: RAMI,
      reporter: MAYA,
      assigned_to: null,
      note: 'He wants money for the ride.',
      messages: [
        message(21, 'target', MARKUP),
        message(22, 'reporter', 'The app already covers it.'),
      ],
    },
  ];
}

function detailOf(r: Report) {
  return {
    id: r.id,
    target_kind: 'member',
    category: r.category,
    source: 'chat',
    status: r.status,
    escalated: r.status === 'escalated',
    created_at: r.created_at,
    target: r.target,
    reporter: r.reporter,
    assigned_to: r.assigned_to,
    note: r.note,
    resolution_reason: null,
    updated_at: AT,
    closed_at: ['actioned', 'dismissed'].includes(r.status) ? AT : null,
    has_conversation: true,
    evidence: {
      schema: 1,
      captured_at: AT,
      target: { display_name: r.target.display_name, faculty: null },
      trip: {
        direction: 'to_campus',
        departure_at: '2026-12-21T06:30:00+00:00',
        status: 'completed',
        notes: null,
        // A coordinate the server should never send: the console must drop it (R-8).
        stops: [{ seq: 1, label: 'Dbayeh pick-up', lat: 33.93421, lng: 35.59187 }],
      },
      messages: r.messages,
      request_note: null,
    },
    target_history: {
      account_status: 'active',
      reports_received_12m: 1,
      blocking_cancellations: 0,
      sanctions: [],
    },
    related: [],
  };
}

/**
 * Answers every `rpc/*` call of the console from an in-memory queue of two open reports, as `roles` would see it.
 * A call this stand-in does not know is answered 404 not_found, which the console shows as an error.
 */
export async function fakeStaffApi(
  page: Page,
  roles: ('moderator' | 'admin')[],
): Promise<FakeStaffApi> {
  const reports = makeReports();
  const audit = new Map<string, AuditRow[]>();
  const calls: FakeStaffApi['calls'] = [];
  const admin = roles.includes('admin');

  const find = (id: unknown) => reports.find((r) => r.id === id);
  const note = (id: string, action: string, reason: string | null) => {
    audit.set(id, [{ action, at: AT, actor: LINA, reason, diff: {} }, ...(audit.get(id) ?? [])]);
  };
  const summary = (r: Report) => ({
    id: r.id,
    status: r.status,
    escalated: r.status === 'escalated',
    closed_at: null,
    updated_at: AT,
    assigned_to: r.assigned_to,
  });
  const refuse = (code: string, status: number) => ({
    status,
    body: { code: `PT${String(status)}`, message: code, details: null, hint: `errors.${code}` },
  });
  const ok = (body: unknown) => ({ status: 200, body });

  function answer(name: string, args: Record<string, unknown>): { status: number; body: unknown } {
    const report = find(args['p_report_id']);
    const reason = typeof args['p_reason'] === 'string' ? args['p_reason'] : null;
    switch (name) {
      case 'get_public_config':
        return ok({
          'auth.provider': 'keycloak',
          'app.min_version': { android: '0.0.0', ios: '0.0.0' },
          'app.maintenance': false,
        });
      case 'admin_session_start':
        return ok({ started_at: new Date().toISOString() });
      case 'admin_whoami':
        return ok({
          user_id: LINA.user_id,
          display_name: LINA.display_name,
          roles,
          account_status: 'active',
          aal: 'aal2',
          mfa: { required: true, enrolled: true },
          environment: null,
          wallet_provider: null,
          flags: {},
        });
      case 'admin_list_reports': {
        const filter = (args['p_filter'] ?? {}) as { status?: string[] };
        const rows = reports
          .filter((r) => filter.status === undefined || filter.status.includes(r.status))
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((r) => ({
            id: r.id,
            target_kind: 'member',
            category: r.category,
            source: 'chat',
            status: r.status,
            escalated: r.status === 'escalated',
            created_at: r.created_at,
            target: r.target,
            reporter: r.reporter,
            assigned_to: r.assigned_to,
            open_on_target: 1,
          }));
        return ok({ rows, next_cursor: null });
      }
      case 'admin_get_report':
        return report === undefined ? refuse('not_found', 404) : ok(detailOf(report));
      case 'admin_entity_audit':
        return ok(audit.get(String(args['p_entity_id'])) ?? []);
      case 'admin_assign_report': {
        if (report === undefined) return refuse('not_found', 404);
        if (args['p_assignee'] === null) {
          if (report.status !== 'in_review') return refuse('invalid_state', 409);
          report.status = 'open';
          report.assigned_to = null;
        } else {
          // A moderator takes a report for themselves only (03 admin_assign_report); naming anyone else is refused.
          if (args['p_assignee'] !== LINA.user_id) return refuse('forbidden', 403);
          if (report.status !== 'open') return refuse('invalid_state', 409);
          report.status = 'in_review';
          report.assigned_to = LINA;
        }
        note(report.id, 'report.assign', null);
        return ok(summary(report));
      }
      case 'admin_dismiss_report':
      case 'admin_escalate_report':
      case 'admin_reopen_report': {
        if (report === undefined) return refuse('not_found', 404);
        const step = {
          admin_dismiss_report: { to: 'dismissed', audit: 'report.dismiss' },
          admin_escalate_report: { to: 'escalated', audit: 'report.escalate' },
          admin_reopen_report: { to: 'in_review', audit: 'report.reopen' },
        }[name];
        const allowed =
          name === 'admin_reopen_report'
            ? admin && ['dismissed', 'actioned'].includes(report.status)
            : name === 'admin_escalate_report'
              ? report.status === 'in_review'
              : report.status === 'in_review' || (admin && report.status === 'escalated');
        if (!allowed) {
          // An escalated report is an admin's: a moderator is refused by role, any other wrong state by state.
          return report.status === 'escalated' && !admin
            ? refuse('forbidden', 403)
            : refuse('invalid_state', 409);
        }
        report.status = step.to;
        note(report.id, step.audit, reason);
        return ok(summary(report));
      }
      case 'admin_get_user': {
        const target = reports.map((r) => r.target).find((p) => p.user_id === args['p_user_id']);
        return target === undefined
          ? refuse('not_found', 404)
          : ok({
              user_id: target.user_id,
              display_name: target.display_name,
              account_status: 'active',
              suspended_until: null,
              staff_roles: [],
              active_action_id: null,
            });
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
        const ids = (args['p_report_ids'] ?? []) as string[];
        for (const id of ids) {
          const closing = find(id);
          if (closing !== undefined && closing.status === 'in_review') {
            closing.status = 'actioned';
            note(id, `moderation.${String(args['p_action']).split('_')[0]}`, reason);
          }
        }
        return ok({
          action_id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
          action: args['p_action'],
          ends_at: null,
          status: 'active',
          trips_cancelled: 0,
          bookings_cancelled: 0,
          reports_actioned: ids.length,
        });
      }
      default:
        return refuse('not_found', 404);
    }
  }

  await page.route('**/rest/v1/rpc/*', async (route: Route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const name = new URL(request.url()).pathname.split('/').pop() ?? '';
    const args = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    calls.push({ name, args });
    const result = answer(name, args);
    await route.fulfill({
      status: result.status,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(result.body),
    });
  });
  return { calls, report: find };
}
