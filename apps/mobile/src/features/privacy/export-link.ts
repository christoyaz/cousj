// The data export's link (05 M60; the /security-review note of part 4a): @cousj/schemas already refuses a link
// that is not an https signed link of the exports bucket; the app opens it only when it is also on this build's
// own API origin, compared as origins (scheme, host and port), never as a string prefix, so a look-alike host or a
// link whose user name is ours is never opened. The link is a bearer link for 15 minutes: nothing here stores or
// logs it.

/** True when `link` and `apiUrl` are both links and share one origin; false for anything else. */
export function isOwnApiLink(link: string, apiUrl: string): boolean {
  try {
    const own = new URL(apiUrl);
    const given = new URL(link);
    return own.origin !== 'null' && given.origin === own.origin;
  } catch {
    return false;
  }
}
