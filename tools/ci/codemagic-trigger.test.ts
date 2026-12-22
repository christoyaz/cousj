// The iOS lane's trigger (design 09 §5.5; B06; ADR 0003): ios-sim.yml starts the Codemagic workflow through
// the builds API. The request follows Codemagic's REST API page (POST /builds, x-auth-token); the first real
// call waits for the student's token.
import { describe, expect, it } from 'vitest';
import { WORKFLOW_ID, buildId, buildPage, buildRequest, summary } from './codemagic-trigger.ts';

const TOKEN = 'fake-token-for-tests';
const APP = '0123456789abcdef01234567';
const input = { token: TOKEN, appId: APP, branch: 'step/b06-ios-lane', suite: 'ios-evidence' };

describe('buildRequest', () => {
  it('posts the workflow, the branch and the suite to the builds API, the token in its header only', () => {
    const request = buildRequest(input);
    expect(request.url).toBe('https://api.codemagic.io/builds');
    expect(request.init.method).toBe('POST');
    expect(request.init.headers).toEqual({
      'Content-Type': 'application/json',
      'x-auth-token': TOKEN,
    });
    expect(JSON.parse(request.init.body)).toEqual({
      appId: APP,
      workflowId: 'ios-sim-lane',
      branch: 'step/b06-ios-lane',
      environment: { variables: { SUITE: 'ios-evidence' } },
    });
    expect(request.init.body).not.toContain(TOKEN);
    expect(WORKFLOW_ID).toBe('ios-sim-lane');
  });

  it('names a missing token or app id, never printing a value', () => {
    expect(() => buildRequest({ ...input, token: '' })).toThrow(
      'codemagic-trigger: CODEMAGIC_API_TOKEN is not set: the student creates it (design 09 §5.12, ADR 0003)',
    );
    expect(() => buildRequest({ ...input, token: undefined })).toThrow(
      'CODEMAGIC_API_TOKEN is not set',
    );
    expect(() => buildRequest({ ...input, appId: undefined })).toThrow(
      'codemagic-trigger: CODEMAGIC_APP_ID is not set: the student sets the repository variable (design 09 §5.12)',
    );
  });

  it.each([
    [{ appId: 'not an id!' }, 'CODEMAGIC_APP_ID is not a Codemagic app id'],
    [{ branch: '' }, 'the branch is missing or not a plain branch name'],
    [{ branch: '-x' }, 'not a plain branch name'],
    [{ branch: 'a..b' }, 'not a plain branch name'],
    [{ branch: 'a b' }, 'not a plain branch name'],
    [{ branch: 'main;rm' }, 'not a plain branch name'],
    [{ suite: 'Bad suite' }, 'the suite must be a Maestro tag'],
    [{ suite: undefined }, 'the suite must be a Maestro tag'],
  ])('refuses %j', (change, message) => {
    expect(() => buildRequest({ ...input, ...change })).toThrow(message);
  });

  it('never puts the token in an error message', () => {
    for (const change of [{ appId: 'bad id' }, { branch: '' }, { suite: '' }]) {
      try {
        buildRequest({ ...input, ...change });
      } catch (error) {
        expect(String(error)).not.toContain(TOKEN);
      }
    }
  });
});

describe('buildId', () => {
  it('reads the build id of a 2xx answer', () => {
    expect(buildId(200, '{"buildId":"5fabc6414c483700143f4f92"}')).toBe('5fabc6414c483700143f4f92');
  });

  it.each([
    [
      401,
      '{"error":"unauthorized"}',
      'codemagic-trigger: Codemagic answered 401: {"error":"unauthorized"}',
    ],
    [200, 'not json', 'codemagic-trigger: Codemagic answered 200 without a build id'],
    [200, '{"buildId":"../x"}', 'codemagic-trigger: Codemagic answered 200 without a build id'],
    [200, '[]', 'codemagic-trigger: Codemagic answered 200 without a build id'],
  ])('refuses %s %s', (status, body, message) => {
    expect(() => buildId(status, body)).toThrow(message);
  });

  it('shortens a long error body', () => {
    expect(() => buildId(500, 'x'.repeat(1000))).toThrow(
      `codemagic-trigger: Codemagic answered 500: ${'x'.repeat(200)}…`,
    );
  });
});

describe('the job summary', () => {
  it('links the build page', () => {
    const page = buildPage(APP, '5fabc6414c483700143f4f92');
    expect(page).toBe(`https://codemagic.io/app/${APP}/build/5fabc6414c483700143f4f92`);
    expect(summary('main', 'ios-evidence', page)).toBe(
      `### iOS simulator lane\n\nCodemagic workflow \`ios-sim-lane\`, branch \`main\`, suite \`ios-evidence\`: ${page}\n`,
    );
  });
});
