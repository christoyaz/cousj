// The boot gate's routing (05 §3.1, §3.2; B24): the route each boot state lands on, and the paths each state
// may stay on. Stack.Protected has no redirectTo before SDK 58, so the gate falls through to the state's first
// allowed screen (05 §3.1). A path is what usePathname() gives: route groups do not show in it, so
// `/privacy/export` is (account)/privacy/export.tsx and `/legal/charter` is (public)/legal/[doc].tsx. A UX
// guard only: authorisation is always the server's (RLS and the RPCs' caller checks).
import type { BootState } from './boot-machine';

/**
 * The route a state lands on; null for unreachable, which BootCover draws over any guarded route (#208).
 * `from` is the path being left: a member who has just accepted "Before you start" is `active` while still on
 * `/charter`, and the first run's next page is About you (M06b), the same place M06's own Continue goes, so the
 * two never race to different pages.
 */
export function bootHref(state: BootState, from?: string): string | null {
  switch (state.kind) {
    case 'signedOut':
      return '/welcome';
    case 'updateRequired':
      return '/update-required';
    case 'restricted':
      return '/restricted';
    case 'deletionScheduled':
      return '/deletion-scheduled';
    case 'needsOnboarding':
      return '/charter';
    case 'active':
      return from === '/charter' ? '/about-you' : '/';
    case 'unreachable':
      return null;
  }
}

/** The day page and the navigation page of one trip: what a driver needs to finish it. */
const TRIP_DAY = /^\/trip\/[^/]+\/(day|navigate)$/;

const within = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * auth/callback, auth/goodbye and (public): no guard (05 §3.1), so no boot state redirects or covers them. The
 * goodbye page opens right after a scheduled deletion, when the member is already signed out (B43).
 */
export const isUnguarded = (path: string) =>
  path === '/auth/callback' ||
  path === '/auth/goodbye' ||
  path.startsWith('/legal/') ||
  path === '/help' ||
  path === '/emergency';

/**
 * The pages that belong to one state, so no other state may stay on them. `/about-you` is not here: M06b is
 * the first run's second page, and it saves through update_my_profile, which takes an active member only, so
 * it follows "Before you start" and an active member may stay on it (needsOnboarding may too).
 */
const STATE_PAGES = [
  '/welcome',
  '/update-required',
  '/restricted',
  '/charter',
  '/deletion-scheduled',
];

/** True when `state` may stay on `path` (05 §3.1's guards). */
export function isAllowed(state: BootState, path: string): boolean {
  if (isUnguarded(path)) return true;
  switch (state.kind) {
    case 'signedOut':
      // About too: version, build, commit and environment only, which the iOS lane films (B06).
      return path === '/welcome' || path === '/settings/about';
    case 'updateRequired':
      return path === '/update-required';
    case 'restricted':
      return path === '/restricted' || within(path, '/privacy');
    case 'deletionScheduled':
      // Nothing else: no search, no chat, no deep link. A trip still being driven may be finished (03 §3.18).
      return path === '/deletion-scheduled' || TRIP_DAY.test(path);
    case 'needsOnboarding':
      return path === '/charter' || path === '/about-you';
    case 'active':
      return !STATE_PAGES.includes(path);
    case 'unreachable':
      return false;
  }
}
