import { describe, expect, it } from 'vitest';
import { redirectFor, targetOf } from './target.ts';

describe('the hosts a check may be aimed at (08 §25: our own local stack and staging only)', () => {
  it('accepts the local stack and our staging API, and nothing else', () => {
    expect(targetOf('http://127.0.0.1:54321')).toEqual({
      api: 'http://127.0.0.1:54321',
      local: true,
    });
    expect(targetOf('https://api.cousj-staging.duckdns.org/')).toEqual({
      api: 'https://api.cousj-staging.duckdns.org',
      local: false,
    });
  });

  it.each([
    'https://api.example.com',
    'http://api.cousj-staging.duckdns.org',
    'https://api.cousj-staging.duckdns.org.example.com',
    'https://user@api.cousj-staging.duckdns.org',
    'https://api.cousj-staging.duckdns.org:8443',
    'https://api.cousj-staging.duckdns.org/auth',
    'not a url',
    '',
  ])('refuses %s', (url) => {
    expect(() => targetOf(url)).toThrow(/refusing/);
  });

  it('picks the app redirect of that stack', () => {
    expect(redirectFor(targetOf('http://localhost:54321'))).toBe('cousj-dev://auth/callback');
    expect(redirectFor(targetOf('https://api.cousj-staging.duckdns.org'))).toBe(
      'cousj-staging://auth/callback',
    );
  });
});
