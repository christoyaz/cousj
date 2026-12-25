// The Calendar page in a real browser (design 06 §9.8, §13.3): the dates of the year, and an admin's new date, which
// is counted by a dry run before the reason is given. The staff API is a stand-in (fake-calendar-api.ts).
import { en, expect, expectAccessible, test } from './fixtures';
import { fakeCalendarApi } from './fake-calendar-api';
import { openSignedIn } from './rpc-stub';

const t = (key: string) => en(`console.calendar.${key}`);

test('a moderator reads the dates and is offered no change', async ({ page }) => {
  await fakeCalendarApi(page, ['moderator']);
  await openSignedIn(page, '/calendar');
  await expect(page.getByRole('heading', { level: 1, name: t('title') })).toBeVisible();
  await expect(page.getByText('Matrix day')).toBeVisible();
  await expect(page.getByText('Campus closed: works')).toBeVisible();
  await expect(page.getByRole('button', { name: t('add') })).toHaveCount(0);
  await expectAccessible(page);
});

test('an admin adds a date: a dry run first, then the reason', async ({ page }) => {
  const calls = await fakeCalendarApi(page, ['admin']);
  await openSignedIn(page, '/calendar');
  await page.getByRole('button', { name: t('add') }).click();
  const form = page.getByRole('dialog', { name: t('form.add') });
  const inTwentyDays = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  await form.getByLabel(t('form.date'), { exact: true }).fill(inTwentyDays);
  await form.getByLabel(t('form.name')).fill('Board holiday');
  await expectAccessible(page);
  await form.getByRole('button', { name: t('form.review') }).click();

  const confirm = page.getByRole('dialog', {
    name: t('confirm.title').replace('{{name}}', 'Board holiday'),
  });
  await expect(confirm).toContainText('Booked passengers: 2');
  await expectAccessible(page);
  await confirm.getByLabel(en('console.reason.label')).fill('A fictitious reason for the test');
  await confirm.getByRole('button', { name: t('confirm.save') }).click();
  await expect(page.getByRole('status')).toContainText(
    t('saved').replace('{{name}}', 'Board holiday'),
  );
  const saves = calls.filter((call) => call.name === 'admin_upsert_holiday');
  expect(saves.map((call) => call.args['p_dry_run'])).toEqual([true, false]);
});

test('on a narrow screen the table scrolls, not the page (06 §8)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await fakeCalendarApi(page, ['admin']);
  await openSignedIn(page, '/calendar');
  await expect(page.getByText('Matrix day')).toBeVisible();
  const beyond = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(beyond).toBeLessThanOrEqual(0);
});
