import type { RecognitionTracks } from '@arca/api-contract/client';
import { expect, test } from '@playwright/test';
import { expectAccessible } from './accessible.js';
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
test("Revalidação's section index works by keyboard and keeps every source", async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await page.goto(`${databaseServer.origin}/recognition`);

  const index = page.getByRole('navigation', { name: 'Caminhos por país' });
  const links = index.getByRole('link');
  await expect(links.first()).toHaveAttribute('aria-current', 'location');
  // A phone's row says there is more past its edge, and shows nothing beyond the arrow.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await expect(index.locator('[data-more-edge="end"]')).toBeVisible();
    expect(await sliverPastEdges(index)).toBe(0);
  }
  const destinations = page.locator('section[id^="recognition-"]');
  await expect(destinations).toHaveCount(await links.count());

  // No official page the tracks cite is dropped from any destination.
  const { tracks } = (await (
    await page.request.get(`${databaseServer.origin}/v1/recognition-tracks`)
  ).json()) as RecognitionTracks;
  for (const track of tracks) {
    for (const { country, steps: cited } of track.destinations) {
      const shown = page.locator(`#recognition-${track.id}-${country}`);
      const linked = await shown
        .getByRole('list', { name: 'Fontes' })
        .getByRole('link')
        .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
      expect(new Set(linked)).toEqual(
        new Set(cited.flatMap(({ sources }) => sources.map(({ url }) => new URL(url).href))),
      );
      // The last card reaches its section's edge, so none sits alone beside a void.
      const [section, last] = await Promise.all([
        shown.boundingBox(),
        shown.locator('ol > li').last().boundingBox(),
      ]);
      expect((last?.x ?? 0) + (last?.width ?? 0)).toBeCloseTo(
        (section?.x ?? 0) + (section?.width ?? 0),
        0,
      );
    }
  }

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
