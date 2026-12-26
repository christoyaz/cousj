// The boot runner (05 §6.1, M01, §9.1; B24, carried from B11c): what the app reads at start, fed to
// decideBoot. With a session it reads get_public_config() and get_my_account_state() side by side, each under
// the 10 s limit, and keeps the account state in the account_state_cache (05 §7.6). Offline it routes on that
// cache: when the device says it is offline (no call is made), or when the account read finds no network
// (`network`: the fetch failed, nothing answered). A read that times out, a blocked answer, a server error or
// a malformed answer is not offline: M01's "We can't reach CoUSJ right now." (decideBoot's `unreachable`).
// Without a session only get_public_config() is read: the sign-in button needs its provider; when that read
// finds no network, it is M02 with S-OFF.
import { getMyAccountState, type AccountStateClient } from '@cousj/api-client';
import {
  clearAccountStateCache,
  readAccountStateCache,
  writeAccountStateCache,
  type CacheStore,
} from './account-cache';
import { decideBoot, type AccountSnapshot, type BootInput, type BootState } from './boot-machine';
import {
  BOOT_TIMEOUT_MS,
  readPublicConfig,
  type PublicConfig,
  type RpcClient,
} from './public-config';

/** The part of the Supabase client the boot uses. */
export type BootClient = RpcClient & AccountStateClient;

export interface BootRun {
  client: BootClient;
  session: BootInput['session'];
  /** The device's own word on its connection; false skips the server and uses the cache. */
  online: boolean;
  build: BootInput['build'];
  /** AsyncStorage when left out. */
  cache?: CacheStore;
  now?: () => Date;
}

type AccountRead = { account: AccountSnapshot | null; offline: boolean };

// Counts the boots that found no session. An account read that started before one must not write its answer back.
let sessionsEnded = 0;

async function readAccount(
  client: AccountStateClient,
  cache: CacheStore | undefined,
  now: () => Date,
): Promise<AccountRead> {
  const endedBefore = sessionsEnded;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BOOT_TIMEOUT_MS);
  try {
    const { data, error } = await getMyAccountState(client, controller.signal);
    if (data !== null) {
      if (endedBefore === sessionsEnded) await writeAccountStateCache(data, now(), cache);
      return {
        account: {
          status: data.status,
          onboarded: data.onboarded,
          ...(data.deletionDueAt === undefined ? {} : { deletionDueAt: data.deletionDueAt }),
        },
        offline: false,
      };
    }
    if (error.code === 'network')
      return { account: await readAccountStateCache(cache), offline: true };
    return { account: null, offline: false };
  } catch {
    return { account: null, offline: false };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * get_public_config() through readPublicConfig (so @cousj/api-client still makes and parses the call), noting
 * whether the fetch itself failed: a status-0 answer before the 10 s abort, the `network` of
 * transport-error.ts. getPublicConfig turns every failure into null, and without a session this is the only
 * read, so the runner looks at the answer on its way (05 M01: offline without a session is M02 with S-OFF).
 */
async function readConfigNoting(
  client: RpcClient,
): Promise<{ config: PublicConfig | null; offline: boolean }> {
  let noNetwork = false;
  const watched: RpcClient = {
    rpc: (name) => ({
      abortSignal: (signal) =>
        Promise.resolve(client.rpc(name).abortSignal(signal)).then((answer) => {
          noNetwork = (answer as { status?: unknown }).status === 0 && !signal.aborted;
          return answer;
        }),
    }),
  };
  const config = await readPublicConfig(watched);
  return { config, offline: config === null && noNetwork };
}

export async function runBoot(run: BootRun): Promise<BootState> {
  const { client, session, build, cache } = run;
  const now = run.now ?? (() => new Date());
  // No session: whatever is cached belongs to someone who is signed out (05 §6.1 step 5, every way out of a
  // session), so the next member on this phone never enters on it.
  if (session === 'none' || session === 'expired') {
    sessionsEnded += 1;
    await clearAccountStateCache(cache);
  }
  if (!run.online) {
    const account = session === 'present' ? await readAccountStateCache(cache) : null;
    return decideBoot({ session, online: false, config: null, account, build });
  }
  if (session !== 'present') {
    const { config, offline } = await readConfigNoting(client);
    return decideBoot({ session, online: !offline, config, account: null, build });
  }
  const [config, read] = await Promise.all([
    readPublicConfig(client),
    readAccount(client, cache, now),
  ]);
  return decideBoot({ session, online: !read.offline, config, account: read.account, build });
}
