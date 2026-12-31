// The start-up read of get_public_config() (design 06 §7.2, AC-5; 01 class C4; 02 DM-2: anon may call it):
// the console waits for the runtime public config (the sign-in provider first) and hands it down. A failed,
// malformed or slow answer shows the full-page "Service unavailable" with Retry and no detail (06 §4.6).
import type { PublicConfig } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button';
import { Screen } from '../components/Screen';

/** The app's boot limit too (packages/api-client/src/public-config.ts). */
// Its query key, ['public-config'], is public data: the sign-out paths of B19 clear the query cache, which
// reads it again once, through this gate (review round 1).
export const PUBLIC_CONFIG_TIMEOUT_MS = 10_000;

const PublicConfigContext = createContext<PublicConfig | null>(null);

export function usePublicConfig(): PublicConfig {
  const config = useContext(PublicConfigContext);
  if (config === null) throw new Error('usePublicConfig needs the PublicConfigGate around it');
  return config;
}

export interface PublicConfigGateProps {
  /** Reads get_public_config(); resolves null on a server error or a malformed answer. */
  load: (signal: AbortSignal) => Promise<PublicConfig | null>;
  children: ReactNode;
}

async function loadWithin(
  load: PublicConfigGateProps['load'],
  signal: AbortSignal,
): Promise<PublicConfig> {
  const limit = new AbortController();
  const abort = () => limit.abort();
  const timer = setTimeout(abort, PUBLIC_CONFIG_TIMEOUT_MS);
  signal.addEventListener('abort', abort);
  try {
    const config = await load(limit.signal);
    if (config === null) throw new Error('public config unavailable');
    return config;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export function PublicConfigGate({ load, children }: PublicConfigGateProps) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['public-config'],
    queryFn: ({ signal }) => loadWithin(load, signal),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (query.isSuccess) {
    return (
      <PublicConfigContext.Provider value={query.data}>{children}</PublicConfigContext.Provider>
    );
  }
  if (query.isPending && query.fetchStatus === 'fetching') {
    return (
      <>
        <title>{t('console.shell.productName')}</title>
        <p className="sr-only" role="status">
          {t('console.boot.loading')}
        </p>
      </>
    );
  }
  return (
    <Screen role="alert" className="text-center">
      <title>{t('console.shell.productName')}</title>
      <h1 className="text-xl font-semibold">{t('console.boot.unavailable.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('console.boot.unavailable.body')}</p>
      <Button onClick={() => void query.refetch()} disabled={query.isFetching}>
        {t('console.boot.retry')}
      </Button>
    </Screen>
  );
}
