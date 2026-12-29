import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible.js';
import { signedIn } from './case-accounts.js';
import { horizontalOverflow } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

// Runs in the phone and desktop projects: a row above the list, or a column beside it.
test("Revalidação's section index works by keyboard and keeps every source", async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await page.goto(`${databaseServer.origin}/recognition`);

  const index = page.getByRole('navigation', { name: 'Caminhos por país' });
  const links = index.getByRole('link');
  await expect(links.first()).toHaveAttribute('aria-current', 'location');
  const destinations = page.locator('section[id^="recognition-"]');
  await expect(destinations).toHaveCount(await links.count());

  // Every step keeps its official source and the day it was read.
  const steps = destinations.getByRole('listitem').filter({ hasText: /^Etapa \d/ });
  const sources = steps.getByRole('list', { name: 'Fontes' });
  await expect(sources).toHaveCount(await steps.count());
  for (const list of await sources.all()) {
    await expect(list.getByRole('link').first()).toHaveAttribute('href', /^https:/);
    await expect(list).toContainText(/conferida em \d{2}\/\d{2}\/\d{4}/);
  }

  const second = links.nth(1);
  await second.focus();
  await page.keyboard.press('Enter');
  const heading = destinations.nth(1).getByRole('heading', { level: 4 });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(second).toHaveAttribute('aria-current', 'location');
  await expect(links.first()).not.toHaveAttribute('aria-current', 'location');

  expect(await horizontalOverflow(page)).toBe(0);
  await expectAccessible(page);
  expect(problems).toEqual([]);
});
