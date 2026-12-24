// 05 §9.1's 15 s limit on the code exchange, at the request: auth-js takes no signal and stores whatever
// session answers, however late, over a newer one (a shared phone). An exchange that is given up, after 15 s
// or because a newer one starts, is aborted, so its answer never reaches auth-js.
export const EXCHANGE_TIMEOUT_MS = 15_000;

// The sign-in page's own 15 s starts before the request does: when it ends, the request ends with it.
let page: AbortSignal | undefined;

/** The next exchange is given up as soon as `signal` aborts. */
export function giveUpWith(signal: AbortSignal): void {
  page = signal;
}

function isExchange(input: Parameters<typeof fetch>[0]): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const { pathname, searchParams } = new URL(url);
  return pathname.endsWith('/auth/v1/token') && searchParams.get('grant_type') === 'pkce';
}

export function limitExchange(base: typeof fetch): typeof fetch {
  let current: AbortController | null = null;
  return async (input, init) => {
    if (!isExchange(input)) return base(input, init);
    current?.abort();
    const attempt = new AbortController();
    current = attempt;
    if (page?.aborted === true) attempt.abort();
    else page?.addEventListener('abort', () => attempt.abort());
    const timer = setTimeout(() => attempt.abort(), EXCHANGE_TIMEOUT_MS);
    try {
      const response = await base(input, { ...init, signal: attempt.signal });
      // The body too is inside the limit: nothing of a given-up attempt goes on.
      const body = await response.text();
      if (attempt.signal.aborted) throw new TypeError('The exchange was given up');
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } finally {
      clearTimeout(timer);
    }
  };
}
