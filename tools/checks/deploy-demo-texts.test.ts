// infra/scripts/deploy.sh and the demo legal texts (B43). On a new host the migrations run before app.env is set, so the
// six migrations that publish the texts find nowhere to run: deploy.sh publishes them again once the setting is made.
// The functions themselves publish on staging and local only, once (supabase/tests/database/85, 86, 92, 93, 94 and 95).
import { describe, expect, it } from 'vitest';
import { read } from './lib/repo.ts';

const deploy = read('infra/scripts/deploy.sh');
const CALLS = [
  'select private.publish_demo_legal_texts()',
  'select private.publish_demo_privacy_v2();',
  'select private.publish_demo_privacy_v3();',
  'select private.publish_demo_privacy_v4();',
  'select private.publish_demo_privacy_v5();',
  'select private.publish_demo_privacy_v6();',
];

describe('deploy.sh publishes the demo legal texts on a new host', () => {
  const setting = deploy.indexOf('alter database postgres set app.env');
  const [first = -1, second = -1, third = -1, fourth = -1, fifth = -1, sixth = -1] = CALLS.map(
    (call) => deploy.indexOf(call),
  );

  it('calls all six in the order of their versions, after app.env is set', () => {
    expect(setting).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(setting);
    expect(second).toBeGreaterThan(first);
    // the third publishes only where the second is the current notice
    expect(third).toBeGreaterThan(second);
    expect(fourth).toBeGreaterThan(third);
    expect(fifth).toBeGreaterThan(fourth);
    expect(sixth).toBeGreaterThan(fifth);
  });

  // In one transaction both notices would get the same publication time, and either could be the current one.
  it('runs them in a new session, each in its own transaction', () => {
    const from = deploy.lastIndexOf('psql_as ', first);
    const block = deploy.slice(from, deploy.indexOf('\nSQL', first));
    expect(from).toBeGreaterThan(setting);
    expect(block).toMatch(/^psql_as postgres <<'SQL'\n/u);
    expect(block).not.toMatch(/--single-transaction|\bbegin\b/u);
  });
});
