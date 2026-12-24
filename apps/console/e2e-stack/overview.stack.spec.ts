// The Overview on the demo seed, signed in for real (design 06 §9.2 Acceptance; B46): the counts are the seed's
// known reports and contest (supabase/seed/demo-safety.json), for all campuses and per campus. Run after
// `pnpm demo:reset --target local`: pnpm e2e:console -- --config playwright.stack.config.ts
import { en, expect, expectAccessible, test } from '../e2e/fixtures';
import { assertLocal, assertLocalDocker, signInAsStaff, totp } from './totp-sign-in';

const secrets = new Map<string, string>();
const t = (key: string, count: number) =>
  en(`console.overview.needs.${key}_${count === 1 ? 'one' : 'other'}`).replace(
    '{{count}}',
    String(count),
  );

test('the code is RFC 6238’s, and only this machine is touched', () => {
  // RFC 6238 appendix B, the SHA-1 key at 59 s, its last six digits.
  expect(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)).toBe('287082');
  expect(() => {
    assertLocal('https://console.example.test/login');
  }).toThrow('not this machine');
  // Nor another machine's Docker, whatever the console's address says.
  expect(() => {
    assertLocalDocker('tcp://build.example.test:2376', undefined);
  }).toThrow('Docker');
  expect(() => {
    assertLocalDocker('unix:///var/run/docker.sock', 'ssh://build.example.test');
  }).toThrow('Docker');
  expect(() => {
    assertLocalDocker('unix:///var/run/docker.sock', undefined);
  }).not.toThrow();
});

test('the seeded moderator sees the seed’s counts, per campus too', async ({ page }) => {
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: secrets });
  const needs = page.getByRole('list', { name: en('console.overview.needs.title') });
  await expect(needs.getByRole('link')).toHaveText([
    t('reportsUnassigned', 1),
    t('reportsMine', 2),
    t('contestsOpen', 1),
  ]);
  const nav = page.getByRole('navigation');
  const waiting = (count: number) =>
    en('console.shell.nav.waiting').replace('{{count}}', String(count));
  await expect(nav.getByRole('link', { name: en('console.reports.title') })).toContainText(
    waiting(3),
  );
  await expect(nav.getByRole('link', { name: en('console.contests.title') })).toContainText(
    waiting(1),
  );
  const rows = page.getByRole('table', { name: en('console.overview.campuses.caption') });
  await expect(rows.getByRole('row')).toHaveCount(10); // the header and the nine active campuses
  await expectAccessible(page);

  const filter = page.getByRole('combobox', { name: en('console.campus.label') });
  await filter.selectOption({ label: 'CFDSS Huvelin' });
  await expect(rows.getByRole('row')).toHaveCount(2);
  await expect(needs.getByRole('link')).toHaveText([
    t('reportsUnassigned', 1),
    t('contestsOpen', 1),
  ]);
  await filter.selectOption({ label: 'CST Mar Roukoz' });
  await expect(needs.getByRole('link')).toHaveText([t('reportsMine', 1)]);
  await filter.selectOption({ label: 'CIS Innovation & Sport' });
  await expect(needs.getByRole('link')).toHaveText([t('reportsMine', 1)]);
});

test('a second sign-in asks only for the code', async ({ page }) => {
  await signInAsStaff(page, { persona: 'moderator', totpSecrets: secrets });
  await expect(
    page.getByRole('heading', { level: 1, name: en('console.overview.title') }),
  ).toBeVisible();
});
