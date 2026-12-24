// The signed-in suite of the iOS lane (B06; DS-12): sign in, map, search and a trip page against staging. It has its
// own Codemagic workflow, so the About run never needs the variable group, and it stops at its first step, naming
// what is missing, before a build spends the month's minutes (09 §5.10).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import { buildRequest } from './codemagic-trigger.ts';
import { problems } from './ios-lane-env.ts';

const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

const STAGING = 'https://api.cousj-staging.duckdns.org';
const env = {
  EXPO_PUBLIC_SUPABASE_URL: STAGING,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fictitious',
  MAESTRO_PERSONA_PASSWORD: 'fictitious-password',
};
const allowed =
  'ADDITIONAL_REDIRECT_URLS=cousj-staging://auth/callback,cousj-dev://auth/callback\n';

describe('what the signed-in run needs before it builds', () => {
  it('says nothing when the three variables are there and staging takes its callback', () => {
    expect(problems(env, allowed)).toEqual([]);
  });

  it('names every missing variable and the group', () => {
    const said = problems({}, allowed).join('\n');
    for (const name of Object.keys(env)) expect(said).toContain(name);
    expect(said).toContain('ios_lane');
  });

  it('refuses a key that is not a publishable one, without printing it', () => {
    const said = problems(
      { ...env, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc123' },
      allowed,
    ).join('\n');
    expect(said).toContain('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    expect(said).not.toContain('abc123');
  });

  it('refuses while staging does not list the callback of this build', () => {
    const said = problems(env, 'ADDITIONAL_REDIRECT_URLS=cousj-staging://auth/callback\n').join();
    expect(said).toContain('cousj-dev://auth/callback');
  });
});

describe('the lane of the signed-in suite', () => {
  type Workflow = {
    max_build_duration: number;
    environment: { groups?: string[]; vars: Record<string, string> };
    scripts: { name: string; script: string }[];
  };
  const { workflows } = parse(read('codemagic.yaml'), { merge: true }) as {
    workflows: Record<string, Workflow>;
  };
  const signedIn = workflows['ios-sim-signed-in'];
  const about = workflows['ios-sim-lane'];

  it('takes the group by name and sets none of its variables itself', () => {
    expect(signedIn?.environment.groups).toEqual(['ios_lane']);
    for (const name of Object.keys(env))
      expect(signedIn?.environment.vars).not.toHaveProperty(name);
    expect(about?.environment.groups).toBeUndefined();
  });

  it('checks the variables first, then does what the About run does, within the same cap', () => {
    expect(signedIn?.scripts[0]?.script).toBe('node tools/ci/ios-lane-env.ts');
    expect(signedIn?.scripts.slice(1)).toEqual(about?.scripts);
    expect(signedIn?.max_build_duration).toBeLessThanOrEqual(60);
  });

  it.each([
    ['ios-signed-in', 'ios-sim-signed-in'],
    ['ios-evidence', 'ios-sim-lane'],
  ])('suite %s starts %s', (suite, workflow) => {
    const request = buildRequest({ token: 't', appId: 'a1', branch: 'main', suite });
    expect(JSON.parse(request.init.body)).toMatchObject({ workflowId: workflow });
  });
});

describe('the flows of the signed-in suite', () => {
  const root = join(repoRoot, 'e2e/maestro');
  const tagged = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => file.endsWith('.yaml'))
    .filter((file) => /^ {2}- ios-signed-in$/m.test(read(`e2e/maestro/${file}`)))
    .sort();

  it('are sign in, search, map and a trip page, none of which changes the data', () => {
    expect(tagged).toEqual([
      'auth/sign-in.yaml',
      'home/where-to-campus.yaml',
      'map/sheet-heights.yaml',
      'trips/trip-page.yaml',
    ]);
  });

  it('answer the "Open in" question iOS asks after each link', () => {
    for (const file of tagged) {
      const text = read(`e2e/maestro/${file}`);
      const links = text.match(/^\s*- openLink:/gm)?.length ?? 0;
      expect([file, text.match(/tapOn: 'Open'/g)?.length ?? 0]).toEqual([file, links]);
    }
  });
});
