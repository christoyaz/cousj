// The account_state_cache (05 §7.6, §9.1; M01): the last account state get_my_account_state() gave, kept in
// AsyncStorage so a cold start offline with a session can enter the app. It holds 05 §7.6's four fields and
// nothing else of the answer: `{ status, onboarded, driver_attested, checked_at }` (low sensitivity, cleared
// on sign-out). Storage is best effort: a failed read is "nothing cached", a failed write or clear is skipped,
// so the boot never stops on the disk.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AccountState } from '@cousj/api-client';
import type { AccountSnapshot } from './boot-machine';

export const ACCOUNT_STATE_CACHE_KEY = 'account_state_cache';
/** The date of a scheduled deletion, kept apart from 05 §7.6's four fields (B43); absent when none is scheduled. */
export const ACCOUNT_DELETION_DUE_KEY = 'account_deletion_due';

/** The part of AsyncStorage the cache uses. */
export interface CacheStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const STATUSES: readonly string[] = ['active', 'suspended', 'banned'];

/** Keeps 05 §7.6's fields of `state`, read at `now`. */
export async function writeAccountStateCache(
  state: AccountState,
  now: Date,
  store: CacheStore = AsyncStorage,
): Promise<void> {
  const entry = {
    status: state.status,
    onboarded: state.onboarded,
    driver_attested: state.driverAttested,
    checked_at: now.toISOString(),
  };
  try {
    // The date first: if the second write fails, the old status stays with the new date, never a new status with a
    // stale date, so an offline start fails toward the page (the server refuses new actions all the same).
    if (state.deletionDueAt === undefined) await store.removeItem(ACCOUNT_DELETION_DUE_KEY);
    else await store.setItem(ACCOUNT_DELETION_DUE_KEY, state.deletionDueAt);
    await store.setItem(ACCOUNT_STATE_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Best effort: the next boot online writes it again.
  }
}

/** The cached account snapshot, or null when none is stored or what is stored is not one. */
export async function readAccountStateCache(
  store: CacheStore = AsyncStorage,
): Promise<AccountSnapshot | null> {
  try {
    const stored = await store.getItem(ACCOUNT_STATE_CACHE_KEY);
    if (stored === null) return null;
    const entry: unknown = JSON.parse(stored);
    if (typeof entry !== 'object' || entry === null) return null;
    const { status, onboarded } = entry as { status?: unknown; onboarded?: unknown };
    if (typeof status !== 'string' || !STATUSES.includes(status)) return null;
    if (typeof onboarded !== 'boolean') return null;
    const snapshot: AccountSnapshot = { status: status as AccountSnapshot['status'], onboarded };
    const due = await store.getItem(ACCOUNT_DELETION_DUE_KEY);
    if (due !== null && !Number.isNaN(Date.parse(due))) snapshot.deletionDueAt = due;
    return snapshot;
  } catch {
    return null;
  }
}

/** Removes the cache (sign-out, 05 §6.1 step 5). */
export async function clearAccountStateCache(store: CacheStore = AsyncStorage): Promise<void> {
  try {
    await store.removeItem(ACCOUNT_STATE_CACHE_KEY);
    await store.removeItem(ACCOUNT_DELETION_DUE_KEY);
  } catch {
    // Best effort, as the other prefs of 05 §7.6.
  }
}
