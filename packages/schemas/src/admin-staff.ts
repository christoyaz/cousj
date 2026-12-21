// admin_list_staff() answer (B41; 06 §9.6): one row per member who holds a staff role, for the console's Staff
// page. A name, an account state, the roles with who granted them and when, the last console sign-in and whether
// MFA is enrolled: never an e-mail or the member role. The console shows what is parsed here, so a malformed answer
// is null (a fault, never a half-drawn page). The keys are the server's own (snake_case); zod drops every key not
// named here. Role and account state stay text, so the page labels a value this build does not know generically.
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });

const staffMember = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  account_status: z.string(),
  roles: z.array(
    z.object({
      role: z.string(),
      granted_at: instant,
      granted_by: z.object({ user_id: z.uuid(), display_name: z.string() }).nullable(),
    }),
  ),
  last_sign_in_at: instant.nullable(),
  mfa_enrolled: z.boolean(),
});

export type StaffMember = z.infer<typeof staffMember>;

export function parseAdminStaff(answer: unknown): StaffMember[] | null {
  const parsed = z.array(staffMember).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

// admin_grant_role and admin_revoke_role answers (06 §9.6): what was changed. The role stays text, like the list's.
const roleGranted = z.object({ user_id: z.uuid(), role: z.string(), granted_at: instant });
const roleRevoked = z.object({ user_id: z.uuid(), role: z.string() });
export type RoleGranted = z.infer<typeof roleGranted>;
export type RoleRevoked = z.infer<typeof roleRevoked>;

export function parseRoleGranted(answer: unknown): RoleGranted | null {
  const parsed = roleGranted.safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseRoleRevoked(answer: unknown): RoleRevoked | null {
  const parsed = roleRevoked.safeParse(answer);
  return parsed.success ? parsed.data : null;
}
