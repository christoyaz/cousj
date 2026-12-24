// get_my_account_state()'s answer (B24; 02 §7.1; 05 §6.1, §7.6, M09; 08 §5.4 step 5): the caller's own account
// state, which the boot runner routes on. Built by 20261128100000_b24b_account_state.sql. The parsed value
// keeps only what the app reads: the server's `roles` (the caller's own staff roles) is dropped, since the app
// never shows a role and the console reads its own. A malformed answer is null.
import { z } from 'zod';

/** The two texts the first run asks the member to accept (05 M06). */
export type AwaitedDocumentKind = 'charter' | 'privacy_notice';

/** The caller's account state, as the app uses it. Timestamps stay ISO 8601 strings. */
export interface AccountState {
  /** `suspended` only while the suspension runs; an ended one reads `active`. */
  status: 'active' | 'suspended' | 'banned';
  suspendedUntil: string | null;
  statusChangedAt: string;
  /** The first run is done (the onboarded_at stamp, 02 §5.2). */
  onboarded: boolean;
  onboardedAt: string | null;
  /** A live 18+ attestation of any wording (v1 never re-asks it, 08 §5.10). */
  ageConfirmed: boolean;
  /** The charter and privacy notice whose current version the member has not accepted; null when none is published. */
  documentsAwaiting: readonly { kind: AwaitedDocumentKind; version: string | null }[];
  /** A live, unexpired driver attestation of the current wording (05 M08 asks again otherwise). */
  driverAttested: boolean;
  locale: string;
  acceptInvites: boolean;
  deletionRequestedAt: string | null;
  /** The day the deletion completes at the latest, as the server gives it; only while a deletion is scheduled. */
  deletionDueAt?: string;
}

const timestamp = z.iso.datetime({ offset: true });

const schema = z.object({
  status: z.enum(['active', 'suspended', 'banned']),
  suspended_until: timestamp.nullable(),
  status_changed_at: timestamp,
  onboarded: z.boolean(),
  onboarded_at: timestamp.nullable(),
  age_confirmed: z.boolean(),
  documents_awaiting: z.array(
    z.object({
      kind: z.enum(['charter', 'privacy_notice']),
      version: z.string().min(1).nullable(),
    }),
  ),
  driver_attested: z.boolean(),
  locale: z.string().min(1),
  accept_invites: z.boolean(),
  deletion_requested_at: timestamp.nullable(),
  // Sent by the server since B43; an older answer has none.
  deletion_due_at: timestamp.nullish(),
});

export function parseAccountState(answer: unknown): AccountState | null {
  const parsed = schema.safeParse(answer);
  if (!parsed.success) return null;
  const d = parsed.data;
  return {
    status: d.status,
    suspendedUntil: d.suspended_until,
    statusChangedAt: d.status_changed_at,
    onboarded: d.onboarded,
    onboardedAt: d.onboarded_at,
    ageConfirmed: d.age_confirmed,
    documentsAwaiting: d.documents_awaiting.map(({ kind, version }) => ({ kind, version })),
    driverAttested: d.driver_attested,
    locale: d.locale,
    acceptInvites: d.accept_invites,
    deletionRequestedAt: d.deletion_requested_at,
    ...(d.deletion_due_at == null ? {} : { deletionDueAt: d.deletion_due_at }),
  };
}
