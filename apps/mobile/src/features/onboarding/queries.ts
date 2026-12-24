// M06's server work as hooks (B24; 05 §2: a screen calls hooks, the hooks call the api-client; 05 M06, §6.1).
// useFirstRunTexts reads get_my_account_state(), then get_legal_document(kind) for each awaited text that has
// a published version, the charter first, and says whether the first run is already done (no text awaits and
// 18+ is confirmed). When no text awaits and only 18+ is missing, it reads both texts, so the box still holds
// the terms M06's first tick box names (05 M06, S0-78); Continue then sends the 18+ confirmation alone.
// useAcceptFirstRun runs first-run-submit.ts's acceptFirstRun on the awaited texts, at the versions shown.
// useSignOut ends the session on this phone (05 §6.1 Sign-out, step 3). The reads and the
// write each get 05 §6.1's 10 s; a read left behind by the page is aborted and its answer dropped.
// useAttestDriver runs first-run-submit.ts's submitDriverStatements for M08's Confirm (05 M08, S0-81), at
// driver-wording.ts's version, with the same 10 s; a page left before it answers aborts it and drops it.
import {
  getLegalDocument,
  getMyAccountState,
  type AccountState,
  type AccountStateClient,
  type AwaitedDocumentKind,
  type LegalDocument,
  type LegalDocumentClient,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { signOutOnThisPhone } from '../auth/sign-out-here';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { DRIVER_WORDING_VERSION } from './driver-wording';
import {
  acceptFirstRun,
  submitDriverStatements,
  type DriverStatementsResult,
  type FirstRunResult,
} from './first-run-submit';

/** 05 §6.1's limit on the boot's reads, kept here for M06's reads and its Continue. */
const LIMIT_MS = 10_000;

/** The order the texts are shown in, whatever order the server listed them in (as Continue sends them). */
const ORDER: Record<AwaitedDocumentKind, number> = { charter: 0, privacy_notice: 1 };

// A call that rejected (a client set to throw): nothing it said is kept.
const UNKNOWN: AppError = { code: 'unknown', params: {} };

type Awaiting = AccountState['documentsAwaiting'];

/** What M06 shows: the texts, the read's error, or nothing, since the first run is already done. */
export type FirstRunTexts =
  | { status: 'loading' }
  | { status: 'failed'; error: AppError }
  | { status: 'onboarded' }
  | {
      status: 'ready';
      /** The published texts, the charter first. */
      documents: readonly LegalDocument[];
      /** What Continue accepts: each awaited text at its version, null when none is published. */
      awaiting: Awaiting;
    };

/** The part of the Supabase client the reads use. */
export type FirstRunReadClient = AccountStateClient & LegalDocumentClient;

/** M06's reads, under one signal. */
export async function readFirstRunTexts(
  client: FirstRunReadClient,
  signal: AbortSignal,
): Promise<Exclude<FirstRunTexts, { status: 'loading' }>> {
  const state = await getMyAccountState(client, signal);
  if (state.error !== null) return { status: 'failed', error: state.error };
  const { documentsAwaiting, ageConfirmed } = state.data;
  if (documentsAwaiting.length === 0 && ageConfirmed) return { status: 'onboarded' };
  // Both texts accepted and 18+ still missing: nothing awaits, yet the page asks to accept the terms it shows.
  const kinds: AwaitedDocumentKind[] =
    documentsAwaiting.length === 0
      ? ['charter', 'privacy_notice']
      : documentsAwaiting.filter(({ version }) => version !== null).map(({ kind }) => kind);
  const published = [...kinds].sort((a, b) => ORDER[a] - ORDER[b]);
  const reads = await Promise.all(published.map((kind) => getLegalDocument(client, kind, signal)));
  const documents: LegalDocument[] = [];
  for (const read of reads) {
    if (read.error !== null) return { status: 'failed', error: read.error };
    documents.push(read.data);
  }
  return { status: 'ready', documents, awaiting: documentsAwaiting };
}

/** M06's texts; `retry` reads them again, `retrying` is true until that answer comes. */
export function useFirstRunTexts(): { texts: FirstRunTexts; retrying: boolean; retry: () => void } {
  const [texts, setTexts] = useState<FirstRunTexts>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    let live = true;
    void readFirstRunTexts(getSupabase(), controller.signal)
      .catch((): FirstRunTexts => ({ status: 'failed', error: UNKNOWN }))
      .then((next) => {
        clearTimeout(timer);
        if (!live) return;
        setTexts(next);
        setRetrying(false);
      });
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);
  const retry = useCallback(() => {
    setRetrying(true);
    setAttempt((count) => count + 1);
  }, []);
  return { texts, retrying, retry };
}

/** M06's Continue: `submitting` is true while it runs. */
export function useAcceptFirstRun(): {
  submitting: boolean;
  accept: (awaiting: Awaiting, shown: readonly LegalDocument[]) => Promise<FirstRunResult>;
} {
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const accept = useCallback(
    async (awaiting: Awaiting, shown: readonly LegalDocument[]): Promise<FirstRunResult> => {
      setSubmitting(true);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), LIMIT_MS);
      try {
        return await acceptFirstRun(getSupabase(), awaiting, shown, controller.signal);
      } catch {
        return { ok: false, error: UNKNOWN };
      } finally {
        clearTimeout(timer);
        if (mounted.current) setSubmitting(false);
      }
    },
    [],
  );
  return { submitting, accept };
}

/**
 * M08's Confirm: `submitting` is true while it runs. Sends both statements at the wording version shown;
 * a page left before the answer aborts the call, and its answer is dropped (`attest` gives null).
 */
export function useAttestDriver(): {
  submitting: boolean;
  attest: () => Promise<DriverStatementsResult | null>;
} {
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(true);
  const pending = useRef(new Set<AbortController>());
  useEffect(() => {
    mounted.current = true;
    const controllers = pending.current;
    return () => {
      mounted.current = false;
      for (const controller of controllers) controller.abort();
    };
  }, []);
  const attest = useCallback(async (): Promise<DriverStatementsResult | null> => {
    setSubmitting(true);
    const controller = new AbortController();
    pending.current.add(controller);
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    let result: DriverStatementsResult;
    try {
      result = await submitDriverStatements(
        getSupabase(),
        { hasLicence: true, hasInsurance: true, version: DRIVER_WORDING_VERSION },
        controller.signal,
      );
    } catch {
      result = { ok: false, error: UNKNOWN };
    } finally {
      clearTimeout(timer);
      pending.current.delete(controller);
    }
    if (!mounted.current) return null;
    setSubmitting(false);
    return result;
  }, []);
  return { submitting, attest };
}

/**
 * Ends the session on this phone only (05 §6.1 Sign-out): sharing ended, the push token, then the session and its
 * stored copy, whatever the network says (features/auth/sign-out-here.ts). It settles even when a call fails.
 */
export function useSignOut(): () => Promise<void> {
  return useCallback(() => signOutOnThisPhone(), []);
}
