// What the Staff page is about to change (design 06 §9.6): one role of one member, given or taken away. The
// server's roles are text; only the two the database has can be changed from here.
import type { StaffRole } from '@cousj/api-client';

export interface RoleChange {
  kind: 'grant' | 'revoke';
  userId: string;
  name: string;
  role: StaffRole;
}

export function isStaffRole(role: string): role is StaffRole {
  return role === 'moderator' || role === 'admin';
}
