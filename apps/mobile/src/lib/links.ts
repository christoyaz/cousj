// The deep-link parser (design 05 §12): `<scheme>://<path>` in, a route of 05 §3.2 or a refusal out. A link
// only navigates, and it is untrusted input (a push's `data.url`, an inbox row's `deep_link`, any app on the
// phone), so:
// - only the build's own scheme (01 §7.3), written as we write it, and only the paths of 05 §12.1 that
//   05 §3.2's dated amendments keep (the changes and wrap-up sheets have no route, S0-111 and S0-116; the
//   ride request, repeating trip and weekly seat pages are retired, S0-99 and S0-111): those are unknown;
// - printable ASCII only, at most 500 characters (02's `notifications.deep_link`); a path holds only
//   `a-z`, `0-9`, `-` and `/`, so credentials, a host, a port, a dot or an encoded character is refused;
// - an id is a lower-case UUID v4; a parameter is one the path lists, once, with a listed value;
// - a URL that carries a token, in the query or the fragment, is refused whole; a query or a fragment
//   that starts with '?' has that '?' dropped (a URL parser drops it in the fragment only; dropping it in
//   the query too is stricter here, since this only checks tokens and routes; parseAuthCallback keeps the
//   parser's reading of the query), and a name that is empty
//   or holds a character outside `A-Za-z0-9_.-` once decoded (a '?' or '=' among them) is refused too
//   (issue #120).
// The sign-in callback is only named here: its `code` or `error` is read by `parseAuthCallback`
// (@cousj/schemas), never copied into the answer. Nothing here throws or logs, and a refusal carries
// nothing of the link.
import { z } from 'zod';

/** The URL scheme of the build (design 01 §7.3). */
export type LinkScheme = 'cousj' | 'cousj-staging' | 'cousj-dev';

/** The boxes of the Requests tab (05 §12.1). */
export type RequestsBox = 'to_answer' | 'sent' | 'history';

/** A route of 05 §3.2's route table with its parameters, as Expo Router takes it. */
export type LinkRoute =
  | { pathname: '/auth/callback' }
  // `sheet` is set by the app for a notification's tap (openRoute); parseLink never yields it.
  | { pathname: '/trip/[tripId]'; params: { tripId: string; sheet?: LinkSheet } }
  | { pathname: '/trip/[tripId]/day'; params: { tripId: string } }
  | { pathname: '/request/[requestId]'; params: { requestId: string } }
  // `kind`, a trip group's (B92), is set by a notification's tap only; parseLink never yields it.
  | { pathname: '/chat/[conversationId]'; params: { conversationId: string; kind?: 'group' } }
  | { pathname: '/notifications' }
  | { pathname: '/requests'; params: { box: RequestsBox } }
  | { pathname: '/trips' }
  | { pathname: '/rate/[bookingId]'; params: { bookingId: string } }
  | { pathname: '/profile/ratings' }
  | { pathname: '/profile/vehicles' }
  | { pathname: '/wallet' }
  | { pathname: '/wallet/top-up/[topupId]'; params: { topupId: string } }
  | { pathname: '/wallet/withdraw/[withdrawalId]'; params: { withdrawalId: string } }
  | { pathname: '/privacy/export' }
  | { pathname: '/profile/reports' }
  | { pathname: '/restricted' }
  // `at`, the matched trip's departure, is set by a notification's tap only; parseLink never yields it.
  | { pathname: '/find/results'; params: { saved: string; at?: string } };

/**
 * A sheet with no route of its own, presented over the route's screen (05 §3.2): M32 the driver's changes
 * (S0-111), M40 the arrival and wrap-up (S0-116). Only a notification sets it; a link never does.
 */
export type LinkSheet = 'changes' | 'wrapUp';

/** Where a link or a notification leads. `unknown` and `invalid` carry nothing of the input. */
export type LinkResult =
  | { kind: 'route'; route: LinkRoute; sheet?: LinkSheet }
  | { kind: 'unknown' }
  | { kind: 'invalid' };

const INVALID: LinkResult = { kind: 'invalid' };
const UNKNOWN: LinkResult = { kind: 'unknown' };

// 02 `notifications.deep_link`: `char_length(deep_link) <= 500`.
const MAX_LENGTH = 500;
// As in @cousj/schemas' auth-callback: a URL parser strips a raw TAB, LF or CR, so such a URL is refused whole.
const NOT_PRINTABLE_ASCII = /[^!-~]/;
const PATH = /^[a-z0-9/-]*$/;
// A pair's decoded name (issue #120): WHATWG URL reads `&=access_token=T` as an empty name, but a
// querystringify-style reader skips the leading '=' and reads a token, or with `&=code=Y` a second code.
const PLAIN_NAME = /^[A-Za-z0-9_.-]+$/;
const LOWER_CASE = /^[0-9a-f-]+$/;
const TOKEN_NAMES: ReadonlySet<string> = new Set([
  'access_token',
  'refresh_token',
  'id_token',
  'provider_token',
  'provider_refresh_token',
]);

const uuid = z.uuidv4();
const box = z.enum(['to_answer', 'sent', 'history']);

/** True for a lower-case UUID v4, the only id a link or a notification may carry. */
export function isLinkId(value: unknown): value is string {
  return typeof value === 'string' && LOWER_CASE.test(value) && uuid.safeParse(value).success;
}

/**
 * True when a query or a fragment names a token, or holds a name that cannot be decoded or that is not a
 * plain name (empty, or with a character outside `A-Za-z0-9_.-`, such as '?' or '='). One leading '?' is
 * dropped first, as `URLSearchParams` drops it, so `#?access_token=…` is read as the token it is. An empty
 * pair (`&&`, a bare '?') names nothing and is skipped.
 */
function carriesToken(part: string | null): boolean {
  if (part === null) return false;
  const pairs = part.startsWith('?') ? part.slice(1) : part;
  return pairs.split('&').some((pair) => {
    if (pair === '') return false;
    const at = pair.indexOf('=');
    try {
      const name = decodeURIComponent(at === -1 ? pair : pair.slice(0, at));
      return !PLAIN_NAME.test(name) || TOKEN_NAMES.has(name);
    } catch {
      return true;
    }
  });
}

const ID = ':id';

interface Rule {
  /** The path's segments; `ID` stands for the one id. */
  path: readonly string[];
  /** The one parameter the path takes, and needs. */
  query?: 'box' | 'saved';
  /** The sign-in callback: its query and fragment are not read here. */
  unread?: true;
  /** The route, from the path's id and the parameter's value; null when the value is not a listed one. */
  to: (id: string, value: string) => LinkRoute | null;
}

// 05 §12.1, row by row, less the five paths 05 §3.2 retired (above).
const RULES: readonly Rule[] = [
  { path: ['auth', 'callback'], unread: true, to: () => ({ pathname: '/auth/callback' }) },
  { path: ['trip', ID], to: (tripId) => ({ pathname: '/trip/[tripId]', params: { tripId } }) },
  {
    path: ['trip', ID, 'day'],
    to: (tripId) => ({ pathname: '/trip/[tripId]/day', params: { tripId } }),
  },
  {
    path: ['request', ID],
    to: (requestId) => ({ pathname: '/request/[requestId]', params: { requestId } }),
  },
  {
    path: ['chat', ID],
    to: (conversationId) => ({ pathname: '/chat/[conversationId]', params: { conversationId } }),
  },
  { path: ['notifications'], to: () => ({ pathname: '/notifications' }) },
  {
    path: ['requests'],
    query: 'box',
    to: (_id, value) => {
      const parsed = box.safeParse(value);
      return parsed.success ? { pathname: '/requests', params: { box: parsed.data } } : null;
    },
  },
  { path: ['trips'], to: () => ({ pathname: '/trips' }) },
  {
    path: ['rate', ID],
    to: (bookingId) => ({ pathname: '/rate/[bookingId]', params: { bookingId } }),
  },
  { path: ['profile', 'ratings'], to: () => ({ pathname: '/profile/ratings' }) },
  { path: ['wallet'], to: () => ({ pathname: '/wallet' }) },
  {
    path: ['wallet', 'top-up', ID],
    to: (topupId) => ({ pathname: '/wallet/top-up/[topupId]', params: { topupId } }),
  },
  {
    path: ['wallet', 'withdraw', ID],
    to: (withdrawalId) => ({
      pathname: '/wallet/withdraw/[withdrawalId]',
      params: { withdrawalId },
    }),
  },
  { path: ['privacy', 'export'], to: () => ({ pathname: '/privacy/export' }) },
  { path: ['profile', 'reports'], to: () => ({ pathname: '/profile/reports' }) },
  { path: ['restricted'], to: () => ({ pathname: '/restricted' }) },
  {
    path: ['find', 'results'],
    query: 'saved',
    to: (_id, saved) => (isLinkId(saved) ? { pathname: '/find/results', params: { saved } } : null),
  },
];

/** Never throws. `url` is whatever the phone handed over; `scheme` is this build's own (01 §7.3). */
export function parseLink(url: unknown, scheme: LinkScheme): LinkResult {
  if (typeof url !== 'string' || url.length > MAX_LENGTH || NOT_PRINTABLE_ASCII.test(url)) {
    return INVALID;
  }
  const prefix = `${scheme}://`;
  if (!url.startsWith(prefix)) return INVALID;

  const hashAt = url.indexOf('#');
  const head = hashAt === -1 ? url : url.slice(0, hashAt);
  const fragment = hashAt === -1 ? null : url.slice(hashAt + 1);
  const queryAt = head.indexOf('?');
  const path = head.slice(prefix.length, queryAt === -1 ? undefined : queryAt);
  const query = queryAt === -1 ? null : head.slice(queryAt + 1);

  if (carriesToken(query) || carriesToken(fragment)) return INVALID;
  if (!PATH.test(path)) return INVALID;

  const segments = path.split('/');
  const rule = RULES.find(
    (candidate) =>
      candidate.path.length === segments.length &&
      candidate.path.every((segment, at) => segment === ID || segment === segments[at]),
  );
  if (rule === undefined) return UNKNOWN;

  const idAt = rule.path.indexOf(ID);
  const id = idAt === -1 ? '' : segments[idAt];
  if (idAt !== -1 && !isLinkId(id)) return INVALID;

  let value = '';
  if (rule.unread !== true) {
    if (fragment !== null || (query === null) !== (rule.query === undefined)) return INVALID;
    if (rule.query !== undefined && query !== null) {
      const name = `${rule.query}=`;
      if (!query.startsWith(name)) return INVALID;
      value = query.slice(name.length);
    }
  }
  const route = rule.to(id ?? '', value);
  return route === null ? INVALID : { kind: 'route', route };
}
