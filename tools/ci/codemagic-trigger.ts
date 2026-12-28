// The iOS lane's trigger (design 09 §5.5; B06; ADR 0003): ios-sim.yml runs this to start the Codemagic
// workflow `ios-sim-lane` for a branch, through Codemagic's builds API (POST https://api.codemagic.io/builds,
// the token in the x-auth-token header; Codemagic's REST API page, read on Wed 11 Nov 2026), and writes the
// build page to the job summary. The token is read from the environment, sent in the header only and never
// printed; every error names a variable, never its value.
// Usage: CODEMAGIC_API_TOKEN=… CODEMAGIC_APP_ID=… BRANCH=… SUITE=… node tools/ci/codemagic-trigger.ts
import { appendFileSync } from 'node:fs';
import { RUNS } from './ios-sim-run.ts';

export const WORKFLOW_ID = 'ios-sim-lane';
/**
 * The signed-in suites have their own workflow (the staging app, signed ad hoc). A `ios-ds12`
 * name that is no run is refused: built as the About run it could never sign in, and costs the minutes.
 */
export const workflowFor = (suite: string): string => {
  if (suite === 'ios-signed-in' || suite === 'ios-sign-in' || suite in RUNS)
    return 'ios-sim-signed-in';
  if (suite.startsWith('ios-ds12'))
    throw new Error(`no run named ${suite}: the runs are ${Object.keys(RUNS).join(', ')}`);
  return WORKFLOW_ID;
};
const API = 'https://api.codemagic.io/builds';

const fail = (message: string): never => {
  throw new Error(`codemagic-trigger: ${message}`);
};

export interface TriggerInput {
  token?: string | undefined;
  appId?: string | undefined;
  branch?: string | undefined;
  suite?: string | undefined;
}

export function buildRequest(input: TriggerInput): {
  url: string;
  init: { method: 'POST'; headers: Record<string, string>; body: string };
} {
  const token = input.token ?? '';
  if (token === '') {
    fail('CODEMAGIC_API_TOKEN is not set: the student creates it (design 09 §5.12, ADR 0003)');
  }
  const appId = input.appId ?? '';
  if (appId === '') {
    fail('CODEMAGIC_APP_ID is not set: the student sets the repository variable (design 09 §5.12)');
  }
  if (!/^[A-Za-z0-9]{1,64}$/.test(appId)) fail('CODEMAGIC_APP_ID is not a Codemagic app id');
  const branch = input.branch ?? '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(branch) || branch.includes('..')) {
    fail('the branch is missing or not a plain branch name');
  }
  const suite = input.suite ?? '';
  if (!/^[a-z0-9-]+$/.test(suite)) fail('the suite must be a Maestro tag (a-z, 0-9, -)');
  return {
    url: API,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': token },
      body: JSON.stringify({
        appId,
        workflowId: workflowFor(suite),
        branch,
        environment: { variables: { SUITE: suite } },
      }),
    },
  };
}

/** The build id of Codemagic's answer, `{"buildId": "…"}`. */
export function buildId(status: number, body: string): string {
  if (status < 200 || status > 299) {
    const shown = body.length > 200 ? `${body.slice(0, 200)}…` : body;
    fail(`Codemagic answered ${String(status)}: ${shown}`);
  }
  let id: unknown;
  try {
    id = (JSON.parse(body) as { buildId?: unknown } | null)?.buildId;
  } catch {
    id = undefined;
  }
  if (typeof id !== 'string' || !/^[A-Za-z0-9]+$/.test(id)) {
    fail(`Codemagic answered ${String(status)} without a build id`);
  }
  return id as string;
}

/** The build's page [I: the URL pattern is confirmed by the first real run]. */
export const buildPage = (appId: string, id: string): string =>
  `https://codemagic.io/app/${appId}/build/${id}`;

export const summary = (branch: string, suite: string, page: string): string =>
  `### iOS simulator lane\n\nCodemagic workflow \`${workflowFor(suite)}\`, branch \`${branch}\`, suite \`${suite}\`: ${page}\n`;

/* v8 ignore next -- @preserve */
async function main(): Promise<void> {
  const input = {
    token: process.env['CODEMAGIC_API_TOKEN'],
    appId: process.env['CODEMAGIC_APP_ID'],
    branch: process.env['BRANCH'],
    suite: process.env['SUITE'],
  };
  const request = buildRequest(input);
  const response = await fetch(request.url, request.init);
  const id = buildId(response.status, await response.text());
  const page = buildPage(input.appId ?? '', id);
  const text = summary(input.branch ?? '', input.suite ?? '', page);
  console.log(text);
  const file = process.env['GITHUB_STEP_SUMMARY'];
  if (file !== undefined && file !== '') appendFileSync(file, text);
}

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exit(1);
  });
}
