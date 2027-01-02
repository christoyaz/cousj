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
  // A run of 24 Dec published the clock's own time, not the one set; why is not proven. No step may be skipped, and
  // the field is read back.
  it("fails when the dialog's boxes are missing, and reads the time back", () => {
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

describe('the wait for the notifications sheet', () => {
  // Maestro takes the time since the last tap off a wait's limit: after a slow publish it would look only once.
  it.each(['publish/one-day-to-campus.yaml', 'publish/series-and-return.yaml'])(
    '%s starts its clock just before the wait',
    (name) => {
      expect(read(name)).toMatch(
        /- evalScript: \$\{[^\n]+\}\n(?:\s*#[^\n]*\n|- runFlow:\n(?: {4}[^\n]*\n)+)*- extendedWaitUntil:\n\s+visible:\n\s+id: 'notifications-prompt'/,
      );
    },
  );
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

// Flows that stand as proof for a row of the control matrix: a step that may be skipped proves nothing.
describe('the proof flows', () => {
  const proofs = readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.yaml'))
    .filter((name) => /^ {2}- proof$/m.test(read(name)));

  it('are the four of F-08, F-09 and O-13', () => {
    expect(proofs.map((name) => name.replaceAll('\\', '/')).sort()).toEqual([
      'find/campus-separation.yaml',
      'requests/declined.yaml',
      'requests/expired.yaml',
      'requests/withdrawn.yaml',
    ]);
  });

  it.each(proofs)('%s has no optional step and hides no keyboard', (name) => {
    expect(read(name)).not.toMatch(/optional:|hideKeyboard/);
  });

  // The list keeps its old rows until the new answer arrives: absence counts only once the list is back.
  it('reads that the declined row is gone only after the list is back', () => {
    const after = read('requests/declined.yaml').split("id: 'action-bar-start'\n- ")[1] ?? '';
    const back = after.search(/visible: 'Léa Azar, Verified, Asks for a seat\.\*'/);
    const gone = after.indexOf("notVisible: 'Jad Tannous, Asks for a seat.*'");
    expect(back).toBeGreaterThanOrEqual(0);
    expect(gone).toBeGreaterThan(back);
    // Still the list, not an error page, once the row is gone.
    expect(after.slice(gone)).toMatch(/assertVisible: 'Léa Azar, Verified, Asks for a seat\.\*'/);
  });
});

describe('demo scene DS-10', () => {
  // "Karim can contest it (Why were you late?)": the late mark's own contest, not the no-show's.
  it('has the driver contest the late-arrival mark and see it under review', () => {
    const text = read('tripday/late-arrival.yaml');
    const after = text.slice(text.indexOf("id: 'wrapup.contest'"));
    expect(text).toContain("id: 'wrapup.contest'");
    expect(after).toContain("visible: 'Why were you late\\?'");
    expect(after).toContain("id: 'contest.reason.road_closure'");
    expect(after).toContain("id: 'contest.send'");
    expect(after).toContain("visible: '.*mark under review'");
    expect(after).toMatch(/assertNotVisible:\s+id: 'contest\.refusal'/);
  });

  it.each(['tripday/absent.yaml', 'tripday/late-arrival.yaml', 'arrival/contest-no-show.yaml'])(
    '%s carries the scene tag',
    (name) => {
      expect(read(name)).toMatch(/^ {2}- scene:DS-10$/m);
    },
  );
});

// Run 51573520441: at half height the "Open trip day" row puts "Cancel my seat" under the Message bar. Maestro
// still calls a covered row visible, so its tap opened the chat.
describe('trips/late-passenger-cancel.yaml', () => {
  it('raises the sheet to full, and reads that it got there, before it taps Cancel my seat', () => {
    const text = read('trips/late-passenger-cancel.yaml');
    const before = text.slice(0, text.search(/- tapOn:\n\s+id: 'trip\.cancelSeat'/));
    expect(before.match(/- tapOn:\n\s+id: 'trip\.sheet-handle'/g)).toHaveLength(2);
    expect(before).toMatch(
      /- extendedWaitUntil:\n\s+visible:\n\s+id: 'trip\.sheet-handle'\n\s+text: 'Show less'/,
    );
  });
});

// Since #966 a trip.edited notice carries the driver and the day, so its row is titled with them, not the plain
// "Trip changed" of a notice with neither (inbox-text.ts). Run 51832363317 waited for the old title.
describe('the flows that open a trip-change notice', () => {
  const strings = JSON.parse(
    readFileSync(resolve(folder, '../../packages/i18n/en.json'), 'utf8'),
  ) as Record<string, string>;
  const title = strings['notifications.trip.edited.title'] ?? '';

  it.each([
    'trips/edit-time.yaml',
    'trips/edit-pin.yaml',
    'trips/edit-notifies-free-cancel.yaml',
    'notifications/inbox-routes.yaml',
  ])('%s taps the title that names the driver and the day', (name) => {
    const tapped = /- tapOn: "(\.\*[^"\n]*)"/.exec(read(name))?.[1] ?? '(none)';
    const row = title.replace('{{driver}}', 'Karim Haddad').replace('{{day}}', 'Thursday');
    expect(`${row}, Departure 07:30 → 07:40, unread`).toMatch(new RegExp(`^${tapped}$`));
    expect(strings['notifications.trip.edited.title.plain']).not.toMatch(new RegExp(tapped));
  });
});

// A trip.cancelled notice carries the driver and the day too, so its row is not titled "Trip cancelled".
describe('trips/driver-late-cancel-reason.yaml', () => {
  it('waits for and taps the title that names the driver and the day', () => {
    const strings = JSON.parse(
      readFileSync(resolve(folder, '../../packages/i18n/en.json'), 'utf8'),
    ) as Record<string, string>;
    const row = (strings['notifications.trip.cancelled.title.named'] ?? '')
      .replace('{{driver}}', 'Karim Haddad')
      .replace('{{day}}', 'Friday');
    const waited = [
      ...read('trips/driver-late-cancel-reason.yaml').matchAll(
        /(?:tapOn|visible): "(\.\*cancelled[^"\n]*)"/g,
      ),
    ].map((match) => match[1] ?? '');
    expect(waited).toHaveLength(2);
    for (const pattern of waited) {
      expect(`${row}, Car problem, unread`).toMatch(new RegExp(`^${pattern}$`));
    }
  });
});

// Run 51848956873: the data was reset at 23:57 Beirut and the flow worked out its trip's day after midnight.
describe('privacy/pages-and-area.yaml', () => {
  const flow = read('privacy/pages-and-area.yaml');
  const scripts = [...flow.matchAll(/- evalScript: (["'])\$\{(.+)\}\1\n/g)].map((m) => m[2] ?? '');
  /** The chip the flow picks when it starts at `started` and reaches the day chips at `picking`. */
  const chip = (started: string, picking: string): string => {
    const output: Record<string, unknown> = {};
    [started, picking].forEach((now, index) => {
      class Clock extends Date {
        constructor(at?: number) {
          super(at ?? Date.parse(now));
        }
        static override now(): number {
          return Date.parse(now);
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-implied-eval
      const run = new Function('output', 'Date', scripts[index] ?? '') as (
        out: Record<string, unknown>,
        date: unknown,
      ) => void;
      run(output, Clock);
    });
    return String(output['day']);
  };

  it('notes the trip’s day before it first signs in', () => {
    expect(scripts).toHaveLength(2);
    expect(flow.indexOf('- evalScript')).toBeLessThan(flow.indexOf('common/sign-in.yaml'));
  });

  it.each([
    ['2026-12-25T10:00:00Z', '2026-12-25T10:03:00Z', 'Tomorrow'],
    ['2026-12-25T21:58:00Z', '2026-12-25T22:01:00Z', 'Today'],
    ['2026-12-27T10:00:00Z', '2026-12-27T10:03:00Z', 'Tue,? 29 Dec'],
    ['2026-12-27T21:58:00Z', '2026-12-27T22:01:00Z', 'Tomorrow'],
  ])('started %s, picking %s: %s', (started, picking, label) => {
    expect(chip(started, picking)).toBe(label);
  });
});
