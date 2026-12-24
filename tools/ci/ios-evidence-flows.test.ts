// The demo flows the iOS lane records (DS-12; design 05 §19.2 marks them A + i). The first five are the ones that
// only read, or add a chat line, so both simulators can run them against one demo dataset without a reset.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';

const root = join(repoRoot, 'e2e/maestro');
const read = (file: string): string => readFileSync(join(root, file), 'utf8');

const flows = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.yaml') && file !== 'config.yaml');
const recorded = flows.filter((file) => /^ {2}- ios-evidence$/m.test(read(file))).sort();

/** The flow and every sub-flow it calls. */
function withSubFlows(file: string, seen = new Set<string>()): Set<string> {
  seen.add(file);
  for (const match of read(file).matchAll(/(?:runFlow|file): (\S+\.yaml)/g)) {
    const next = join(file, '..', match[1] ?? '').replaceAll('\\', '/');
    if (!seen.has(next)) withSubFlows(next, seen);
  }
  return seen;
}

describe('the flows the iOS lane records', () => {
  it('are About and the first five demo flows', () => {
    expect(recorded).toEqual([
      'auth/sign-in.yaml',
      'chat/quick-reply.yaml',
      'home/where-to-campus.yaml',
      'ios-about.yaml',
      'map/sheet-heights.yaml',
      'pins/no-permission-no-drag.yaml',
    ]);
  });

  it('answer the "Open in" question iOS asks after a link', () => {
    const unanswered = recorded
      .flatMap((file) => [...withSubFlows(file)])
      .filter((file) => file !== 'common/start-dev-client.yaml') // its link exists in development builds only
      .flatMap((file) => {
        const text = read(file);
        const links = text.match(/^\s*- openLink:/gm)?.length ?? 0;
        const answers = text.match(/tapOn: 'Open'/g)?.length ?? 0;
        return links > answers ? [file] : [];
      });
    expect([...new Set(unanswered)]).toEqual([]);
  });

  it('sign the passenger in for the chat, which names the driver', () => {
    expect(read('chat/quick-reply.yaml')).toMatch(/PERSONA_USERNAME: .*maya\.khoury/);
  });
});
