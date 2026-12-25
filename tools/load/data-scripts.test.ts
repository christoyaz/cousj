// B101: the bulk data scripts of load/data/ run by hand on the LOCAL database only. They cannot be run in a unit
// test (they need the demo-seeded database), so these tests read what they promise: one shared refusal in front of
// each, nothing granted to a client role, and the two loaders' known limits written where a reader sees them.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { repoRoot } from '../checks/lib/repo.ts';

const text = (name: string): string => readFileSync(`${repoRoot}load/data/${name}`, 'utf8');
const LOADERS = ['synthetic-trips.sql', 'synthetic-requests.sql', 'synthetic-clean.sql'] as const;

describe('the refusal in front of every synthetic data script', () => {
  it.each(LOADERS)(
    '%s refuses unless app.env is empty, local or ci (an allowlist, case and spaces ignored)',
    (name) => {
      expect(text(name)).toContain(
        "lower(btrim(coalesce(current_setting('app.env', true), ''))) not in ('', 'local', 'ci')",
      );
    },
  );

  it.each(LOADERS)('%s refuses a database that is not the 40-member demo database', (name) => {
    expect(text(name)).toMatch(/count\(\*\) from public\.profiles where is_demo\) <> 40/);
  });

  it('the trips script refuses when fewer than 11 template trips exist (some drivers would get no trip)', () => {
    expect(text('synthetic-trips.sql')).toMatch(/< 11 then\s+raise exception/);
  });
});

describe('what the request script leaves for a client role', () => {
  it('grants nothing to authenticated and enables row-level security on its work list', () => {
    const sql = text('synthetic-requests.sql');
    expect(sql).not.toMatch(/to authenticated/);
    expect(sql).toContain('alter table public.load_work enable row level security');
  });

  it('only picks trips with an hour of lead, as its header says', () => {
    expect(text('synthetic-requests.sql')).toContain("t.departure_at > now() + interval '1 hour'");
  });
});

describe('the clean-up script says what it leaves', () => {
  it('names the consents (append-only, no foreign key) that stay until demo:reset', () => {
    expect(text('synthetic-clean.sql')).toMatch(/consents[^.]*stay[^.]*demo:reset/);
  });
});
