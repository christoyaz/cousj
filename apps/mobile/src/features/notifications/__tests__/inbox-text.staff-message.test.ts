// 06 §5 `p_user_message`: "shown to the affected member in the in-app notification"; 06 §9.5: both parties get the
// outcome plus the message. ctx as admin_apply_sanction and admin_resolve_dispute write it.
import en from '@cousj/i18n/en.json';
import type { TFunction } from 'i18next';
import { createI18n } from '../../../lib/i18n';
import { inboxText } from '../inbox-text';

let t: TFunction;
beforeAll(async () => {
  t = (await createI18n(en)).t;
});
// The staff's words are the row's `message`, which is shown whole; the one-line description would cut them.
const words = (type: string, ctx: Record<string, string>) => {
  const { title, message } = inboxText(t, type, ctx, new Map());
  return `${title} | ${message ?? ''}`;
};
const ACTION = '00000000-0000-4000-8000-0000000000a1';

it.each(['moderation.warned', 'moderation.suspended', 'moderation.banned', 'content.removed'])(
  '%s shows the message the moderator wrote to the member',
  (type) => {
    expect(words(type, { action_id: ACTION, user_message: 'Please keep it civil.' })).toContain(
      'Please keep it civil.',
    );
  },
);
it('contest.resolved shows the message', () => {
  expect(
    words('contest.resolved', { dispute_id: ACTION, outcome: 'accepted', message: 'Thank you.' }),
  ).toContain('Thank you.');
});
it('contest.resolved says which way it went', () => {
  expect(words('contest.resolved', { dispute_id: ACTION, outcome: 'accepted' })).not.toBe(
    words('contest.resolved', { dispute_id: ACTION, outcome: 'not_accepted' }),
  );
});
it('contest.resolved keeps the trip line under its title', () => {
  const ctx = { campus_id: ACTION, direction: 'to_campus', departure_at: '2026-10-12T05:00:00Z' };
  const row = inboxText(
    t,
    'contest.resolved',
    { ...ctx, message: 'Thank you.' },
    new Map([[ACTION, 'CST']]),
  );
  expect(row.description).toContain('CST');
  expect(row.message).toBe('Thank you.');
});
