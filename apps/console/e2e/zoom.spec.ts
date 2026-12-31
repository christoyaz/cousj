// Text at 200 % (design 07 §9, 1.4.4 and 1.4.10): a root font size of 200 % on a desktop window. The page does not
// scroll sideways and a member's decide column lies under the member, not over it. Fictitious data only (09 §4.6).
import type { Page } from '@playwright/test';
import { en, expect, test } from './fixtures';
import { openSignedIn } from './rpc-stub';
import { fakeContestsApi, NO_SHOW } from './fake-contests-api';
import { fakePeopleApi, MAYA } from './fake-people-api';

test.use({ viewport: { width: 1280, height: 800 } });

const bigText = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The area two headings' own words share, in px². */
async function shared(page: Page, a: string, b: string) {
  const box = async (name: string) =>
    (await page.getByRole('heading', { name, exact: true }).boundingBox()) ?? {
      x: 0,
      y: 0,
      width: Infinity,
      height: Infinity,
    };
  const [p, q] = [await box(a), await box(b)];
  return (
    Math.max(0, Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)) *
    Math.max(0, Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y))
  );
}

test('text 200 %: the member page decide column does not lie over the member', async ({ page }) => {
  await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, `/users/${MAYA.user_id}`);
  await page.getByRole('heading', { level: 1, name: MAYA.display_name }).waitFor();
  await bigText(page);
  expect
    .soft(await shared(page, en('console.users.block.identity'), en('console.users.decide.title')))
    .toBe(0);
  expect(await sideways(page), 'page scrolls sideways').toBeLessThanOrEqual(0);
});

test('text 200 %: a member search row keeps every part inside its own space', async ({ page }) => {
  await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, '/users');
  await page.getByRole('textbox', { name: en('console.users.search.query') }).fill('Maya');
  await page.getByRole('button', { name: en('console.users.search.submit') }).click();
  const row = page.getByRole('list', { name: en('console.users.search.results') }).locator('li');
  await row.first().waitFor();
  await bigText(page);
  const spilled = await row
    .first()
    .evaluate((li) =>
      [...li.children]
        .filter((part) => part.scrollWidth > part.clientWidth + 1)
        .map((part) => part.textContent),
    );
  expect(spilled).toEqual([]);
});

test('text 200 %: Staff and roles does not scroll the page sideways', async ({ page }) => {
  await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, '/staff');
  await page.getByRole('table').waitFor();
  await bigText(page);
  expect(await sideways(page), 'page scrolls sideways').toBeLessThanOrEqual(0);
});

test('text 200 %: a contest page does not scroll sideways', async ({ page }) => {
  await fakeContestsApi(page);
  await openSignedIn(page, `/contests/${NO_SHOW}`);
  await page.getByRole('radio', { name: 'Mark voided' }).check();
  await bigText(page);
  const widest = await page.evaluate(() =>
    [...document.querySelectorAll('main *')]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5)
      .map(
        (el) =>
          `${el.tagName}.${el.className} ${el.textContent?.slice(0, 30)} ${el.getBoundingClientRect().right}`,
      )
      .slice(0, 6),
  );
  expect(await sideways(page), widest.join('\n')).toBeLessThanOrEqual(0);
});

// At normal text size the decide column still sits beside what it decides.
const beside = async (page: Page, left: string, right: string) => {
  const x = async (name: string) =>
    (await page.getByRole('heading', { name, exact: true }).boundingBox())?.x ?? 0;
  return (await x(right)) - (await x(left));
};

test('normal size: the member page keeps two columns', async ({ page }) => {
  await fakePeopleApi(page, ['admin']);
  await openSignedIn(page, `/users/${MAYA.user_id}`);
  await expect(page.getByRole('heading', { name: en('console.users.decide.title') })).toBeVisible();
  expect(
    await beside(page, en('console.users.block.identity'), en('console.users.decide.title')),
  ).toBeGreaterThan(200);
});

test('normal size: a contest page keeps two columns', async ({ page }) => {
  await fakeContestsApi(page);
  await openSignedIn(page, `/contests/${NO_SHOW}`);
  const contest = en('console.contests.section.contest');
  const decide = en('console.contests.decide.title');
  await expect(page.getByRole('heading', { name: decide, exact: true })).toBeVisible();
  expect(await beside(page, contest, decide)).toBeGreaterThan(200);
});
