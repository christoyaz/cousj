// The boot state machine (05 §6.1, MOB-02; M01, M09, M10) as pure logic: what the app knows at start in,
// the first screen out. The caller reads the session from LargeSecureStore, get_public_config() and
// get_my_account_state() (or, offline, the account_state_cache of 05 §7.6); the routes come with B08b.
import type { Provider } from '../auth';
import type { PublicConfig } from './public-config';

/** The account state the boot needs: the fields of 05 §7.6's account_state_cache. */
export interface AccountSnapshot {
  status: 'active' | 'suspended' | 'banned';
  /** The first run is done: 18+ confirmed and the current charter and privacy notice accepted. */
  onboarded: boolean;
  /** The day a scheduled deletion completes, or later if something still runs (B43); absent when none is scheduled. */
  deletionDueAt?: string | null;
}

export interface BootInput {
  /** `expired`: a session was stored but its refresh failed (M01's `auth.session_expired`). */
  session: 'none' | 'present' | 'expired';
  online: boolean;
  /** get_public_config(), parsed; null when the call failed or timed out. */
  config: PublicConfig | null;
  /** get_my_account_state() online, the account_state_cache offline; null when neither is known. */
  account: AccountSnapshot | null;
  build: { platform: 'android' | 'ios'; version: string };
}

export type BootState =
  | {
      kind: 'signedOut';
      provider: Provider | null;
      offline: boolean;
      reason: 'auth.session_expired' | null;
    }
  | { kind: 'unreachable' }
  | { kind: 'updateRequired'; reason: 'version' | 'maintenance' }
  | { kind: 'restricted'; status: 'suspended' | 'banned' }
  /** The member asked to delete the account: only a trip still being driven may be finished (03 §3.18). */
  | { kind: 'deletionScheduled'; dueAt: string; offline: boolean }
  | { kind: 'needsOnboarding'; offline: boolean }
  | { kind: 'active'; offline: boolean };

const parts = (version: string): number[] | null =>
  /^\d+(\.\d+)*$/.test(version) ? version.split('.').map(Number) : null;

/** True when `version` is below `min`, number by number; a version that is not plain numbers is too old. */
export function isBelow(version: string, min: string): boolean {
  const have = parts(version);
  const need = parts(min) ?? [];
  if (have === null) return true;
  for (let i = 0; i < Math.max(have.length, need.length); i += 1) {
    const a = have[i] ?? 0;
    const b = need[i] ?? 0;
    if (a !== b) return a < b;
  }
  return false;
}

function forAccount(account: AccountSnapshot, offline: boolean): BootState {
  // Before every other account state: a member who left asks for nothing else (B43). Online, an update that is
  // needed and maintenance still come first (decideBoot).
  if (account.deletionDueAt != null) {
    return { kind: 'deletionScheduled', dueAt: account.deletionDueAt, offline };
  }
  if (account.status !== 'active') return { kind: 'restricted', status: account.status };
  if (!account.onboarded) return { kind: 'needsOnboarding', offline };
  return { kind: 'active', offline };
}

export function decideBoot(input: BootInput): BootState {
  const { config, account } = input;
  if (input.session !== 'present') {
    const reason = input.session === 'expired' ? 'auth.session_expired' : null;
    if (!input.online) {
      return { kind: 'signedOut', provider: config?.provider ?? null, offline: true, reason };
    }
    // The sign-in button needs auth.provider: with no answer from the server there is nothing to open.
    if (config === null) return { kind: 'unreachable' };
    return { kind: 'signedOut', provider: config.provider, offline: false, reason };
  }
  if (!input.online) {
    // Offline with a session: the last known account state, or Try again when there is none.
    return account === null ? { kind: 'unreachable' } : forAccount(account, true);
  }
  if (config === null || account === null) return { kind: 'unreachable' };
  if (isBelow(input.build.version, config.minVersion[input.build.platform])) {
    return { kind: 'updateRequired', reason: 'version' };
  }
  if (config.maintenance) return { kind: 'updateRequired', reason: 'maintenance' };
  return forAccount(account, false);
}
