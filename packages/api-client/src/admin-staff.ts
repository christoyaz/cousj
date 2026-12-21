// The console's Staff read (B41; 06 §9.6, §10): admin_list_staff(), every member who holds a staff role (admin in
// good standing with MFA; not audited, a read). The answer is parsed with @cousj/schemas and settles as the other
// reads do (first-run-reads.ts): the server's parsed error (`forbidden`, `mfa_required`), a fault on the way, or the
// `unknown` error on a malformed answer. The caller owns the time limit and passes its abort signal.
import { parseAdminStaff, type StaffMember } from '@cousj/schemas';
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
