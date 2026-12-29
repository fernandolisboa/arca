import { expect, type Page } from '@playwright/test';

/**
 * Opens a page with one answer held back and checks that what shows meanwhile is as wide, and as
 * divided, as the page that replaces it. `columns` says whether that page has a side column.
 */
export async function expectSameShapeWhileLoading(
  page: Page,
  url: string,
  { held, columns }: { readonly held: string; readonly columns: boolean },
) {
  const main = page.getByRole('main');
  const section = main.locator('> section');
  const boxes = async () => {
    const parts = columns
      ? section.locator('div.grid').first().locator('> *')
      : section.locator('> div').last();
    return section
      .getByRole('heading', { level: 2 })
      .first()
      .or(section)
      .or(parts)
      .evaluateAll((all) =>
        all
          .map((part) => part.getBoundingClientRect())
          .filter(({ width }) => width > 0)
          .map(({ x, width }) => ({ x, width: Math.round(width) }))
          .sort((a, b) => a.x - b.x || b.width - a.width),
      );
  };
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(held, async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto(url);
  await expect(main.locator('.animate-stage-pulse').first()).toBeVisible();
  const loading = await boxes();
  release();
  await page.waitForLoadState('networkidle');
  await expect(main.locator('.animate-stage-pulse')).toHaveCount(0);
  const loaded = await boxes();
  expect(loaded, url).toHaveLength(loading.length);
  // Within a gap's width: nothing a person would see jump.
  loading.forEach(({ x, width }, index) => {
    expect(Math.abs(x - (loaded[index]?.x ?? 0)), url).toBeLessThan(20);
    expect(Math.abs(width - (loaded[index]?.width ?? 0)), url).toBeLessThan(20);
  });
  await page.unroute(held);
}
