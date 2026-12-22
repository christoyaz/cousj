// Sign out on this phone: today's behaviour (what signOutHere and useSignOut do), so the tests below fail for the right reason.
import type { SupabaseClient, SupportedStorage } from '@cousj/api-client';

export const SIGN_OUT_WAIT_MS = 5_000;

export interface SignOutHerePorts {
  endSharing(): Promise<void>;
  removeChannels(): Promise<unknown>;
  unregisterPush(): Promise<void>;
  auth: Pick<SupabaseClient['auth'], 'signOut'>;
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>;
  storageKey: string;
}

export async function signOutOnThisPhone(ports: SignOutHerePorts): Promise<void> {
  await ports.unregisterPush();
  await ports.auth.signOut({ scope: 'local' }).then(
    () => undefined,
    () => undefined,
  );
}
