// The console's Staff read (B41; 06 §9.6, §10): admin_list_staff(), every member who holds a staff role (admin in
// good standing with MFA; not audited, a read). The answer is parsed with @cousj/schemas and settles as the other
// reads do (first-run-reads.ts): the server's parsed error (`forbidden`, `mfa_required`), a fault on the way, or the
// `unknown` error on a malformed answer. The caller owns the time limit and passes its abort signal. Granting and
// revoking a role (admin_grant_role, admin_revoke_role) need an admin with MFA and a recent SSO sign-in; the server
// checks every rule (`self_action_forbidden`, `last_admin`, `target_not_active`, `already_has_role`, `reauth_required`).
import {
  parseAdminStaff,
  parseRoleGranted,
  parseRoleRevoked,
  type RoleGranted,
  type RoleRevoked,
  type StaffMember,
  type StaffRole,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client adminListStaff uses; a SupabaseClient typed with the generated Database has it. */
export interface ListStaffClient {
  rpc(name: 'admin_list_staff'): { abortSignal(signal: AbortSignal): Pending };
}

/** Every staff member with their roles, in name order (admin only). */
export async function adminListStaff(
  client: ListStaffClient,
  signal: AbortSignal,
): Promise<RpcResult<StaffMember[]>> {
  return settle(await client.rpc('admin_list_staff').abortSignal(signal), signal, parseAdminStaff);
}

/** The part of a client adminGrantRole and adminRevokeRole use. */
export interface RoleClient {
  rpc(
    name: 'admin_grant_role' | 'admin_revoke_role',
    args: { p_user_id: string; p_role: StaffRole; p_reason: string },
  ): { abortSignal(signal: AbortSignal): Pending };
}

export interface RoleInput {
  userId: string;
  role: StaffRole;
  /** 10 to 500 characters, staff only. */
  reason: string;
}

/** Gives a member a staff role (audited `role.grant`; granting admin tells the other admins). */
export async function adminGrantRole(
  client: RoleClient,
  input: RoleInput,
  signal: AbortSignal,
): Promise<RpcResult<RoleGranted>> {
  const answer = await client
    .rpc('admin_grant_role', {
      p_user_id: input.userId,
      p_role: input.role,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRoleGranted);
}

/** Takes a staff role away (audited `role.revoke`); the last admin cannot be revoked. */
export async function adminRevokeRole(
  client: RoleClient,
  input: RoleInput,
  signal: AbortSignal,
): Promise<RpcResult<RoleRevoked>> {
  const answer = await client
    .rpc('admin_revoke_role', {
      p_user_id: input.userId,
      p_role: input.role,
      p_reason: input.reason,
    })
    .abortSignal(signal);
  return settle(answer, signal, parseRoleRevoked);
}
