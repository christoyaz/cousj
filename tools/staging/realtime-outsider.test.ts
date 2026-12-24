import { describe, expect, it } from 'vitest';
import { loginPageFor, outsiderVerdict } from './realtime-outsider.ts';
import { targetOf } from './target.ts';

const refused = 'CHANNEL_ERROR: Unauthorized: You do not have permissions to read from this topic';
const good = {
  own: 'SUBSCRIBED',
  outsider: refused,
  anonymous: refused,
  open: 'CHANNEL_ERROR: PrivateOnly: private channels only',
};

describe('the outsider check’s verdict (PT-RT-01, the user: topic)', () => {
  it('passes when the owner joins and everyone else is refused', () => {
    expect(outsiderVerdict(good)).toEqual([]);
  });

  it.each([
    ['own', refused],
    ['outsider', 'SUBSCRIBED'],
    ['anonymous', 'SUBSCRIBED'],
    ['open', 'SUBSCRIBED'],
    // A time-out or a network fault is not a refusal: it proves nothing.
    ['outsider', 'TIMED_OUT: '],
    ['anonymous', 'CHANNEL_ERROR: socket closed'],
    ['open', 'TIMED_OUT: '],
  ] as const)('fails when %s answers %s', (name, answer) => {
    expect(outsiderVerdict({ ...good, [name]: answer })).toHaveLength(1);
  });
});

describe('where a persona’s password may be typed', () => {
  const staging = targetOf('https://api.cousj-staging.duckdns.org');

  it('accepts our identity provider', () => {
    const url = 'https://idp.cousj-staging.duckdns.org/realms/usj-dev/protocol/openid-connect/auth';
    expect(loginPageFor(staging, url)).toBe(url);
    const local = 'http://127.0.0.1:8080/realms/usj-dev/x';
    expect(loginPageFor(targetOf('http://127.0.0.1:54321'), local)).toBe(local);
  });

  it('accepts the sslip.io host of the local stack, for the local stack only', () => {
    const url = 'http://192.168.1.10.sslip.io:8080/realms/usj-dev/x';
    expect(loginPageFor(targetOf('http://127.0.0.1:54321'), url)).toBe(url);
    expect(() => loginPageFor(staging, url)).toThrow(/refusing/);
  });

  it.each([
    'https://login.microsoftonline.com/common/oauth2',
    'http://idp.cousj-staging.duckdns.org/realms/usj-dev',
    'https://idp.cousj-staging.duckdns.org.example.com/x',
    '',
  ])('refuses %s', (url) => {
    expect(() => loginPageFor(staging, url)).toThrow(/refusing/);
  });
});
