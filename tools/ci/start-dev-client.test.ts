// The start of every phone flow: Expo's first-run developer-menu notice has to go, also at large text, where its
// « Continue » is below the screen (run 51802868294, w360, font 2.0: the sheet stayed over the sign-in page).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

const flow = readFileSync(
  resolve(import.meta.dirname, '../../e2e/maestro/common/start-dev-client.yaml'),
  'utf8',
);
const steps = parseAllDocuments(flow)[1]?.toJS() as unknown[];
const MENU = 'This is the developer menu.*';

describe('common/start-dev-client.yaml', () => {
  it('closes the developer menu with back when its Continue button is off the screen', () => {
    expect(steps).toContainEqual({
      runFlow: { when: { visible: MENU }, commands: ['back'] },
    });
  });

  it('waits for the menu too, after the bundle loads', () => {
    expect(flow).toContain(`Continue|${MENU}|Sign in with your USJ account`);
  });

  // Run 53192842703: launchApp with clearState starts the app about 1 s after the wipe, when Android's removal of
  // the old task times out and kills the new process, which then sits on the opening logo.
  it.each(['common/start-dev-client.yaml', 'launch.yaml'])(
    '%s stops and clears the app, pauses, then launches it once without clearing',
    (name) => {
      const source = readFileSync(resolve(import.meta.dirname, '../../e2e/maestro', name), 'utf8');
      const all = JSON.stringify(parseAllDocuments(source)[1]?.toJS());
      const script = name === 'launch.yaml' ? 'common/pause.js' : 'pause.js';
      const split = [
        '"stopApp"',
        '"clearState"',
        JSON.stringify({ runScript: script }),
        '{"launchApp":{"clearState":false',
      ].map((step) => all.indexOf(step));
      expect(split).toEqual([...split].sort((a, b) => a - b));
      expect(split).not.toContain(-1);
      // Once for Android; start-dev-client's other one is iOS's. A second launch would hide a hang on the logo.
      expect(all.split('"launchApp"').length - 1).toBe(name === 'launch.yaml' ? 1 : 2);
    },
  );

  it('launches once on Android, with the location denied, and never a second time', () => {
    const android = (
      steps as { runFlow?: { when?: { platform?: string }; commands?: unknown[] } }[]
    )
      .filter((step) => step.runFlow?.when?.platform === 'Android')
      .flatMap((step) => step.runFlow?.commands ?? []);
    expect(android).toEqual([
      'stopApp',
      'clearState',
      { runScript: 'pause.js' },
      { launchApp: { clearState: false, permissions: { location: 'deny' } } },
    ]);
    expect(JSON.stringify(android)).not.toContain('retry');
  });

  it('pauses for at least 3 seconds', () => {
    const pause = readFileSync(
      resolve(import.meta.dirname, '../../e2e/maestro/common/pause.js'),
      'utf8',
    );
    expect(pause).toContain('Date.now() + 3000');
  });
});
