// PT-RATE-02's last part (design 08 §14.2, V-10) on the demo seed: a member who scans pins past
// limits.search_flag_per_day in one Beirut day is listed on /search-flags, and one search below it is not. The
// searches are real search_trips calls made as the member in the local database; only the ten-minute counter is
// cleared between batches, standing in for the hours a scanner waits, so the day's count is the real one.
// Fictitious personas. Run after `pnpm demo:reset --target local`.
import { execFileSync } from 'node:child_process';
import { en, expect, expectAccessible, test } from '../e2e/fixtures';
import { assertLocal, assertLocalDocker, signInAsStaff } from './totp-sign-in';

const MAYA = '5b000000-0000-4000-8000-000000000002';
const t = (key: string) => en(`console.searchFlags.${key}`);

function psql(sql: string): string {
  const context = ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'];
  assertLocalDocker(
    execFileSync('docker', context, { encoding: 'utf8', timeout: 30_000 }).trim(),
    process.env['DOCKER_HOST'],
  );
  return execFileSync(
    'docker',
    [
      ...['exec', '-i', 'supabase_db_cousj', 'psql', '-U', 'postgres', '-d', 'postgres'],
      ...['-qAt', '-v', 'ON_ERROR_STOP=1'],
    ],
    { input: sql, encoding: 'utf8', timeout: 60_000 },
  ).trim();
}

const counters = () => `private.rate_limit_counters where subject = '${MAYA}'`;

/** `count` searches as Maya, each from another pin of a grid, 50 at a time (the ten-minute cap is 60). */
function scan(count: number): void {
  psql(`begin;
do $$
declare
  v_campus uuid := (select id from public.campuses where code = 'CST');
  v_day date := (now() at time zone 'Asia/Beirut')::date + 1;
begin
  for i in 0..${String(count - 1)} loop
    if i % 50 = 0 then
      delete from ${counters()} and action = 'search_trips@600';
    end if;
    perform set_config('request.jwt.claims', '{"sub": "${MAYA}", "role": "authenticated"}', true);
    set local role authenticated;
    perform public.search_trips('to_campus', v_campus, 33.88 + (i % 10) * 0.005, 35.50 + (i / 10) * 0.005,
      v_day, '08:00');
    reset role;
  end loop;
end $$;
commit;`);
}

const searchesToday = () =>
  Number(
    psql(
      `select coalesce(sum(hits), 0) from ${counters()} and action = 'search_trips@86400'
        and window_start = (now() at time zone 'Asia/Beirut')::date::timestamp at time zone 'Asia/Beirut';`,
    ),
  );

test.afterEach(() => {
  psql(`delete from ${counters()};`);
});

test('a scan past the daily limit puts the member on the unusual-searching page', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: new Map() });
  assertLocal(page.url());
  const limit = Number(psql(`select private.setting('limits.search_flag_per_day') #>> '{}';`));
  psql(`delete from ${counters()};`);
  scan(limit);
  expect(searchesToday()).toBe(limit);

  // The session lives in memory, so the console is moved through its own links, never reloaded.
  const nav = page.getByRole('navigation');
  const open = () => nav.getByRole('link', { name: t('title') }).click();
  const table = page.getByRole('table', { name: t('caption') });
  const maya = table.getByRole('row').filter({ hasText: 'Maya Khoury' });
  const heading = page.getByRole('heading', { level: 1, name: t('title') });

  // At the limit, not over it: not listed. The page's own line about the limit shows that the answer has arrived.
  await open();
  await expect(heading).toBeVisible();
  await expect(page.getByText(new RegExp(`more than ${String(limit)} searches`))).toBeVisible();
  await expect(maya).toHaveCount(0);

  scan(1);
  expect(searchesToday()).toBe(limit + 1);
  // Leaving and coming back reads again.
  await nav.getByRole('link', { name: en('console.overview.title') }).click();
  await open();
  await expect(maya.getByRole('cell', { name: String(limit + 1), exact: true })).toBeVisible();
  await expectAccessible(page);
});
