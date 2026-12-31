// The signed-in suite of the iOS lane (B06; DS-12): sign in, map, search and a trip page against staging, with the
// staging app, whose sign-in callback staging already allows. It has its
// own Codemagic workflow, and it stops at its first step, naming
// what is missing, before a build spends the month's minutes (09 §5.10).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import { buildRequest } from './codemagic-trigger.ts';
import { hostProblem, problems } from './ios-lane-env.ts';
import { forStaging, parseArgs } from './ios-sim-run.ts';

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

  it.each([
    ['EXPO_PUBLIC_SUPABASE_URL', 'http://api.cousj-staging.duckdns.org'],
    ['EXPO_PUBLIC_SUPABASE_URL', 'api.cousj-staging.duckdns.org'],
    ['EXPO_PUBLIC_SUPABASE_URL', 'https://abc123@api.cousj-staging.duckdns.org'],
    ['EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_two words'],
  ])('refuses a %s the app would refuse at launch, without printing it', (name, value) => {
    const said = problems({ ...env, [name]: value }, allowed).join('\n');
    expect(said).toContain(name);
    expect(said).not.toContain(value);
  });

  it('asks staging for its health with the key, and says when it does not answer 200', async () => {
    const asked: [string, string | undefined][] = [];
    const get = (status: number) => (url: string, key: string) => {
      asked.push([url, key]);
      return Promise.resolve(status);
    };
    expect(await hostProblem(env, get(200))).toBeNull();
    expect(asked).toEqual([[`${STAGING}/auth/v1/health`, 'sb_publishable_fictitious']]);
    expect(await hostProblem(env, get(401))).toContain('401');
    expect(await hostProblem(env, () => Promise.reject(new Error('down')))).toContain(
      'did not answer',
    );
  });

  it('refuses while staging does not list the callback of this build', () => {
    const said = problems(env, 'ADDITIONAL_REDIRECT_URLS=https://console.example.test\n').join();
    expect(said).toContain('cousj-staging://auth/callback');
  });

  it('is met by the repository’s staging settings as they are', () => {
    expect(problems(env, read('infra/compose/staging.plain.env'))).toEqual([]);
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
    expect(about?.environment.groups).toEqual(['ios_lane']);
  });

  it('checks the variables first, then builds the staging app, within the same cap', () => {
    const scripts = signedIn?.scripts ?? [];
    expect(scripts[0]?.script).toBe('node tools/ci/ios-lane-env.ts');
    const names = (list: Workflow['scripts']): string[] => list.map((script) => script.name);
    expect(names(scripts.slice(1))).toEqual(
      names(about?.scripts ?? []).map((name) =>
        name.replace('the e2e profile', 'the staging profile'),
      ),
    );
    expect(scripts.slice(1, 3)).toEqual(about?.scripts.slice(0, 2));
    expect(signedIn?.environment.vars['APP_ENV']).toBe('staging');
    expect(
      scripts.find((script) => script.name === 'Prebuild the staging profile')?.script,
    ).toContain('node tools/expo.ts staging prebuild -p ios --clean');
    expect(signedIn?.max_build_duration).toBeLessThanOrEqual(60);
  });

  // Sign-in writes to the Keychain, which refuses an app built with no signature at all. Ad-hoc signing needs no
  // Apple account.
  it('signs the simulator app ad hoc, and runs one simulator', () => {
    const build = signedIn?.scripts.find((script) =>
      script.script.includes('xcodebuild -workspace'),
    );
    expect(build?.script).toContain('CODE_SIGN_IDENTITY=- ');
    expect(build?.script).toContain('CODE_SIGNING_ALLOWED=YES');
    // CocoaPods leaves frameworks unsigned when signing is not required.
    expect(build?.script).not.toContain('CODE_SIGNING_REQUIRED=NO');
    expect(build?.script).toContain('GIT_COMMIT="$CM_COMMIT" xcodebuild');
    expect(build?.script).toContain('-workspace CoUSJStaging.xcworkspace -scheme CoUSJStaging ');
    const run = signedIn?.scripts.at(-1)?.script ?? '';
    expect(run).toContain('--devices "iPhone 17"');
    expect(run).toContain('--suite "$SUITE"');
    expect(run).toContain('--record');
    expect(run).toContain('--variant staging');
  });

  it.each([
    ['ios-signed-in', 'ios-sim-signed-in'],
    ['ios-sign-in', 'ios-sim-signed-in'],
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

  // A tag of its own, so that a run can prove the sign-in alone before the other flows cost minutes (issue #74).
  it('can run the sign-in alone', () => {
    const alone = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => file.endsWith('.yaml'))
      .filter((file) => /^ {2}- ios-sign-in$/m.test(read(`e2e/maestro/${file}`)));
    expect(alone).toEqual(['auth/sign-in.yaml']);
  });

  it('answer the "Open in" question iOS asks after each link', () => {
    for (const file of tagged) {
      const text = read(`e2e/maestro/${file}`);
      const links = text.match(/^\s*- openLink:/gm)?.length ?? 0;
      expect([file, text.match(/tapOn: 'Open'/g)?.length ?? 0]).toEqual([file, links]);
    }
  });
});

describe('the flows on the staging app', () => {
  it('name its identifier and scheme in place of the development ones', () => {
    expect(forStaging("appId: app.cousj.dev\n- openLink: 'cousj-dev://trips'\n")).toBe(
      "appId: app.cousj.staging\n- openLink: 'cousj-staging://trips'\n",
    );
  });

  it('are asked for with --variant staging, and no other variant', () => {
    const args = ['--app', 'x.app', '--suite', 'ios-signed-in'];
    expect(parseArgs([...args, '--variant', 'staging'])).toMatchObject({ variant: 'staging' });
    expect(parseArgs(args)).not.toHaveProperty('variant');
    expect(() => parseArgs([...args, '--variant', 'prod'])).toThrow('--variant');
  });

  // Staging keeps the browser session on iOS, so iOS asks first; the realm still asks for the password every time.
  it('answer the iOS question and still require the form on both platforms', () => {
    const flow = read('e2e/maestro/common/sign-in.yaml');
    expect(flow).toContain("tapOn: 'Continue'");
    expect(flow).toMatch(
      /\n- extendedWaitUntil:\n {4}visible: 'Username or email'\n {4}timeout: 60000\n- tapOn: 'Username or email'\n/,
    );
  });
});
