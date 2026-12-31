import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signedIn } from './case-accounts.js';
import { horizontalOverflow, sliverPastEdges } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

// Runs in the phone and desktop projects: a row above the list, or a column beside it.
test("Saída do país's section index jumps to a section", async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await page.goto(`${databaseServer.origin}/departure`);

  const index = page.getByRole('navigation', { name: 'Seções da lista' });
  await expect(index.getByRole('link')).toHaveCount(5);
  const first = index.getByRole('link', { name: /^Receita Federal/ });
  await expect(first).toHaveAttribute('aria-current', 'location');

  // Every item shows its official source as a chip with the host, and the day it was read.
  const card = page.getByRole('listitem').filter({ hasText: 'Comunicar a saída definitiva' });
  const sources = card.getByRole('list', { name: 'Fontes' });
  await expect(sources.getByRole('link', { name: 'www.gov.br' })).toBeVisible();
  await expect(sources.getByText('conferida em 25/11/2026')).toBeVisible();
  // Two pages of one host are written once, each a numbered page, so no line repeats (#641).
  const passport = page.getByRole('listitem').filter({ hasText: 'Passaporte para cada pessoa' });
  await expect(passport.getByText('www.gov.br', { exact: true })).toHaveCount(1);
  await expect(passport.getByRole('link', { name: /^página / })).toHaveCount(2);

  // A phone's row says there is more past its edge.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await expect(index.locator('[data-more-edge="end"]')).toBeVisible();
    await expect(index.locator('[data-more-edge="start"]')).toHaveCount(0);
    expect(await sliverPastEdges(index)).toBe(0);
  }

  const target = index.getByRole('link', { name: /^Documentos da família/ });
  await target.click();
  const heading = page.getByRole('heading', { level: 4, name: /^Documentos da família/ });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(target).toHaveAttribute('aria-current', 'location');

  // A short last section never reaches the top band; the end of the page marks it.
  const last = index.getByRole('link', { name: /^Origem do dinheiro/ });
  await last.click();
  await expect(last).toHaveAttribute('aria-current', 'location');
  await expect(target).not.toHaveAttribute('aria-current', 'location');

  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    // The index stays beside the list while the page scrolls.
    await expect(index).toBeInViewport();
  }
  expect(await horizontalOverflow(page)).toBe(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
  expect(problems).toEqual([]);
});
