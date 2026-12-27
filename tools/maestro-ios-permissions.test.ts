// What a flow's `permissions` may say on each phone (issue #74). Maestro 2.11 turns `all: deny` into each
// system's own word, but hands a named permission over as written: its simulator driver takes only always,
// inuse, never or unset for the location, and fails the launch on Android's `deny` with no reason printed. All
// four signed-in iPhone flows stopped there.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAllDocuments } from 'yaml';

const folder = resolve(import.meta.dirname, '../e2e/maestro');
const WORDS = { Android: ['allow', 'deny', 'unset'], iOS: ['always', 'inuse', 'never', 'unset'] };
type Phone = keyof typeof WORDS;
const PHONES = Object.keys(WORDS) as Phone[];

interface Command {
  launchApp?: { permissions?: { location?: string } };
  setPermissions?: { permissions?: { location?: string } };
  runFlow?: { when?: { platform?: Phone }; commands?: Command[] } | string;
  retry?: { commands?: Command[] };
  repeat?: { commands?: Command[] };
}

/** Every location word a flow gives, with the phones that can reach the command. */
function locationWords(commands: unknown[], phones: Phone[]): { phone: Phone; word: string }[] {
  return (commands as Command[]).flatMap((command) => {
    if (typeof command !== 'object') return [];
    const word = (command.launchApp ?? command.setPermissions)?.permissions?.location;
    const run = typeof command.runFlow === 'object' ? command.runFlow : undefined;
    const only = run?.when?.platform;
    const inner = run?.commands ?? command.retry?.commands ?? command.repeat?.commands ?? [];
    return [
      ...(word === undefined ? [] : phones.map((phone) => ({ phone, word }))),
      ...locationWords(inner, only === undefined ? phones : phones.filter((p) => p === only)),
    ];
  });
}

const wordsOf = (name: string) =>
  locationWords(
    (parseAllDocuments(readFileSync(join(folder, name), 'utf8'))
      .at(-1)
      ?.toJS() ?? []) as unknown[],
    PHONES,
  );

const flows = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(
  (name) => name.endsWith('.yaml') && !['config.yaml', 'quarantine.yaml'].includes(name),
);

describe('the location word of a flow', () => {
  it.each(flows)('%s says it in a word each phone knows', (name) => {
    for (const { phone, word } of wordsOf(name)) expect(WORDS[phone]).toContain(word);
  });

  it('every flow starts with the location denied, on both phones', () => {
    expect(wordsOf('common/start-dev-client.yaml')).toEqual([
      { phone: 'Android', word: 'deny' },
      { phone: 'iOS', word: 'never' },
    ]);
  });
});

// Safari offers to keep the password Keycloak's form took, over the sign-in sheet; no flow would go on.
describe('common/sign-in.yaml on an iPhone', () => {
  it("closes the system's offer to save the password, only where it shows", () => {
    const steps = parseAllDocuments(readFileSync(join(folder, 'common/sign-in.yaml'), 'utf8'))
      .at(-1)
      ?.toJS() as unknown[];
    expect(steps).toContainEqual({
      runFlow: {
        when: { platform: 'iOS', visible: 'Not Now' },
        commands: [{ tapOn: 'Not Now' }],
      },
    });
  });
});
