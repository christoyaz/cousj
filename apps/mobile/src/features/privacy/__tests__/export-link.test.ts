// The member's export link is opened only when it points at this build's own API address (05 M60; the
// /security-review note on part 4a): the same origin, never a look-alike that merely starts with it.
import { isOwnApiLink } from '../export-link';

const API = 'https://api.cousj-staging.duckdns.org';
const LINK = `${API}/storage/v1/object/sign/exports/u/e.zip?token=abc`;

describe('isOwnApiLink', () => {
  it('accepts a link on the API origin, with or without a path on the API address', () => {
    expect(isOwnApiLink(LINK, API)).toBe(true);
    expect(isOwnApiLink(LINK, `${API}/`)).toBe(true);
  });

  it.each([
    ['another host', 'https://evil.test/storage/v1/object/sign/exports/u/e.zip?token=abc'],
    ['a host that starts with ours', `${API}.evil.test/storage/v1/object/sign/exports/e.zip`],
    ['ours as a user name', 'https://api.cousj-staging.duckdns.org@evil.test/storage/v1/x'],
    ['another port', 'https://api.cousj-staging.duckdns.org:8443/storage/v1/x'],
    ['plain http', 'http://api.cousj-staging.duckdns.org/storage/v1/x'],
    ['not a link', 'api.cousj-staging.duckdns.org/storage/v1/x'],
    ['an empty string', ''],
  ])('refuses %s', (_name, link) => {
    expect(isOwnApiLink(link, API)).toBe(false);
  });

  it('refuses everything when the API address itself is not a link', () => {
    expect(isOwnApiLink(LINK, 'not a url')).toBe(false);
    expect(isOwnApiLink(LINK, '')).toBe(false);
  });
});
