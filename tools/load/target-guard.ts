// Where a load test may point (design 08 §25.2: "load and burst tests (k6) run only against the self-hosted staging
// host, never against third parties"; CLAUDE.md: security testing only against our own `local` stack and our own
// `staging` host). Everything that is not one of those origins is refused: a bare address of another machine, a
// look-alike name, a name with a login in front, a path (a spelling that the URL parser turns into an allowed origin,
// such as a decimal loopback address, is that origin: the runner uses the origin returned, never the raw text). The runner checks the target here
// before Docker starts, and the k6 script carries the same pattern (K6_ALLOWED_TARGET) so it refuses by itself too.

/** The names of our staging host that a test may use (08 §25.2; the API is the load target, so www is not listed). */
export const STAGING_HOSTS: readonly string[] = [
  'cousj-staging.duckdns.org',
  'api.cousj-staging.duckdns.org',
];

const LOCAL_HOSTS: readonly string[] = ['127.0.0.1', 'localhost', '[::1]'];

/**
 * What the k6 script accepts as BASE_URL, with no flag to open it: the local stack over HTTP or the staging host
 * (its bare name or its `api.` name) over HTTPS, an origin only: the same origins as the guard accepts (a test checks that every one the guard hands over passes).
 */
export const K6_ALLOWED_TARGET =
  /^(?:http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}|https:\/\/(?:api\.)?cousj-staging\.duckdns\.org)$/;

export type TargetCheck =
  { ok: true; kind: 'local' | 'staging'; origin: string } | { ok: false; reason: string };

const refuse = (reason: string): TargetCheck => ({ ok: false, reason });

export function checkTarget(target: string, options: { staging: boolean }): TargetCheck {
  if (target === '' || target !== target.trim())
    return refuse('the target is empty or has spaces around it');
  // A backslash is read as a slash by URL parsers and by Docker's host: never part of a plain origin.
  if (target.includes('\\') || target.includes('?') || target.includes('#')) {
    return refuse('the target must be a plain origin: no backslash, query or fragment');
  }
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return refuse('the target is not a URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    return refuse('the target must be http or https');
  if (url.username !== '' || url.password !== '')
    return refuse('the target must not carry a login');
  if (url.pathname !== '/') return refuse('the target must be an origin, with no path');
  if (LOCAL_HOSTS.includes(url.hostname)) {
    if (url.protocol !== 'http:') return refuse('the local stack is plain http');
    // The port is written out (the URL parser drops :80), as the k6 script's pattern needs it.
    if (url.port === '')
      return refuse("write the local stack's port, for example http://127.0.0.1:54321");
    return { ok: true, kind: 'local', origin: url.origin };
  }
  if (STAGING_HOSTS.includes(url.hostname)) {
    if (url.protocol !== 'https:' || url.port !== '')
      return refuse('our staging host is https on its own port');
    if (!options.staging)
      return refuse(
        'this is our staging host: it needs --staging (and Christo knowing of the run)',
      );
    return { ok: true, kind: 'staging', origin: url.origin };
  }
  return refuse(`${url.hostname} is neither the local stack nor our staging host`);
}
