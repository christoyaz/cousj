// admin_list_staff() answer (B41; 06 §9.6). The console draws what is parsed here, so a malformed answer is null
// (a fault, never a half-drawn Staff page), and a key the page does not name (an e-mail, say) is dropped.
import { describe, expect, it } from 'vitest';
import { parseAdminStaff } from './admin-staff.ts';

const ADMIN = '00000000-0000-4000-8000-0000000000a1';
const MOD = '00000000-0000-4000-8000-0000000000b2';
const AT = '2026-12-17T08:00:00+00:00';

const answer = [
  {
    user_id: ADMIN,
    display_name: 'Rita Nader',
    account_status: 'active',
    roles: [{ role: 'admin', granted_at: AT, granted_by: null }],
    last_sign_in_at: AT,
    mfa_enrolled: true,
  },
  {
    user_id: MOD,
    display_name: 'Omar Haddad',
    account_status: 'suspended',
    roles: [
      {
        role: 'moderator',
        granted_at: AT,
        granted_by: { user_id: ADMIN, display_name: 'Rita Nader' },
      },
    ],
    last_sign_in_at: null,
    mfa_enrolled: false,
  },
];

describe('parseAdminStaff', () => {
  it('parses a whole answer, keys as the server names them', () => {
    expect(parseAdminStaff(answer)).toEqual(answer);
  });

  it('accepts an empty list', () => {
    expect(parseAdminStaff([])).toEqual([]);
  });

  it('keeps an account status it does not know as text', () => {
    const odd = [{ ...answer[0], account_status: 'frozen' }];
    expect(parseAdminStaff(odd)?.[0]?.account_status).toBe('frozen');
  });

  it('drops a key the page does not name', () => {
    const extra = [{ ...answer[0], email: 'rita@example.test' }];
    expect(parseAdminStaff(extra)?.[0]).not.toHaveProperty('email');
  });

  it('is null for a malformed answer', () => {
    expect(parseAdminStaff(null)).toBeNull();
    expect(parseAdminStaff({})).toBeNull();
    expect(parseAdminStaff([{ ...answer[0], user_id: 'nope' }])).toBeNull();
    expect(parseAdminStaff([{ ...answer[0], mfa_enrolled: 'yes' }])).toBeNull();
    expect(parseAdminStaff([{ ...answer[0], roles: [{ role: 'admin' }] }])).toBeNull();
    expect(parseAdminStaff([{ ...answer[0], last_sign_in_at: '2026-12-17' }])).toBeNull();
  });
});
