// Steps the emulator run of 24 December showed, or a read of the screens did, that a flow cannot leave to chance.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = resolve(import.meta.dirname, '../e2e/maestro');
const read = (name: string): string => readFileSync(join(folder, name), 'utf8');
const afterPublish = readdirSync(folder, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.yaml'))
  .filter((name) => /id: 'published-(done|return)'/.test(read(name)));

describe('common/set-time.yaml', () => {
  // The run published "leave 07:47": the boxes were not there yet, the typing was skipped and OK kept the clock's time.
  it("waits for the dialog's boxes instead of skipping the typing, and reads the time back", () => {
    const text = read('common/set-time.yaml');
    expect(text).not.toMatch(/when:\s+visible:\s+id: 'input_hour'/);
    expect(text).toMatch(/extendedWaitUntil:\s+visible:\s+id: 'input_hour'/);
    expect(text).toContain("assertVisible: '.*${HOUR}:${MINUTE}.*'");
  });
});

describe('the Published page', () => {
  it('is reached by some flow that taps it', () => {
    expect(afterPublish.length).toBeGreaterThan(0);
  });

  // A first publish on a fresh app may open the notifications sheet over the page's buttons.
  it.each(afterPublish)('%s closes the notifications sheet before it taps the page', (name) => {
    const text = read(name);
    const before = text.slice(0, text.search(/id: 'published-(done|return)'/));
    expect(before).toContain('notifications-prompt-cancel');
  });
});

describe('publish/series-and-return.yaml', () => {
  const flow = (): string => read('publish/series-and-return.yaml');
  const migration = (): string =>
    readFileSync(
      resolve(folder, '../../supabase/migrations/20261222160000_b23_reference_rows.sql'),
      'utf8',
    );
  const dates = (text: string): string[] => text.match(/'20\d\d-\d\d-\d\d'/g) ?? [];

  // The weekly trip starts tomorrow and only that date is inside the 7-day horizon: no date on a holiday.
  it('asks for the dated line unless tomorrow is a seeded holiday', () => {
    expect(flow()).toMatch(
      /indexOf\(output\.tomorrow\) < 0\}\n\s+commands:\n\s+- assertVisible: '\.\*then every \.\*'/,
    );
    expect(flow()).toMatch(
      /indexOf\(output\.tomorrow\) >= 0\}\n\s+commands:\n\s+- assertVisible: 'Every \.\* · To \.\*'\n\s+- assertNotVisible: '\.\*then every \.\*'/,
    );
    expect(flow()).not.toContain('.*then every .*|');
  });

  it('lists the holidays of the migration, no more and no fewer', () => {
    const seeded = dates(migration());
    expect(seeded.length).toBeGreaterThan(0);
    expect(dates(flow())).toEqual([...seeded, ...seeded]);
  });
});
