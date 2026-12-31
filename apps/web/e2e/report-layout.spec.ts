import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { reportDocument } from '../test/report-document.js';
import { signedIn } from './case-accounts.js';
import { horizontalOverflow, sliverPastEdges } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});
// The screens are checked against fixed synthetic answers, so the requests must reach the routes
// below instead of a service worker.
test.use({ serviceWorkers: 'block' });

const widths = [390, 820, 1440] as const;
const reportId = '44444444-4444-4444-8444-444444444444';
const longLabel =
  'Residência temporária por nacionalidade: dois anos, prorrogável, com várias entradas e saídas; entre outros motivos, é cancelada depois de seis meses ou mais fora do país, salvo exceções';
const large = { amount: '100000', currency: 'ARS' };
const page1 = 'https://gov.example/visa';
const page2 = 'https://gov.example/visa/fees';

const source = (id: string, url: string, verifiedAt: string) => ({
  id,
  url,
  title: `Synthetic page ${id}`,
  kind: 'official',
  verifiedAt,
});

/**
 * The synthetic report with what broke the screen: a long label, a large amount, a duration with
 * equal ends and several citations of the same pages.
 */
function stressedDocument() {
  const sources = [
    source('s1', page1, '2026-11-20'),
    source('s2', page1, '2026-11-20'),
    source('s3', page1, '2026-11-20'),
    source('s4', page2, '2026-11-25'),
  ];
  return {
    ...reportDocument,
    strategies: reportDocument.strategies.map((strategy) => ({
      ...strategy,
      totals: [
        {
          currency: 'ARS',
          certain: { min: large, max: null },
          possibleExtra: { min: null, max: null },
        },
      ],
      moves: strategy.moves.map((move) => ({
        ...move,
        result: {
          ...move.result,
          requirements: move.result.requirements.map((item) => ({ ...item, sources })),
          durations: move.result.durations.map((item) => ({
            ...item,
            title: longLabel,
            min: 'P2Y',
            max: 'P2Y',
          })),
          totals: [
            {
              currency: 'ARS',
              certain: { min: large, max: null },
              possibleExtra: { min: null, max: null },
            },
          ],
        },
      })),
    })),
  };
}

const listed = {
  reportId,
  writtenAt: '2026-12-03T12:00:00Z',
  style: 'dossier',
  outOfDate: true,
  ruleUpdated: true,
  sharedWith: [],
};

async function answerReports(page: Page) {
  const document = stressedDocument();
  await page.route(
    (url) => url.pathname === '/v1/case/report',
    (route) => route.fulfill({ json: { ...listed, document, ruleUpdates: [] } }),
  );
  await page.route(
    (url) => url.pathname === '/v1/case/report/shared',
    (route) =>
      route.fulfill({
        json: {
          reportId,
          writtenAt: listed.writtenAt,
          style: 'dossier',
          author: 'Ana',
          document,
        },
      }),
  );
  await page.route(
    (url) => url.pathname === '/v1/case/report/access',
    (route) => route.fulfill({ json: { people: [] } }),
  );
  await page.route(
    (url) => url.pathname === '/v1/case/reports',
    (route) =>
      route.fulfill({
        json: {
          reports: [{ ...listed, title: 'Todos juntos com Ana' }],
          cap: 30,
          live: null,
          shared: [],
        },
      }),
  );
}

/** How many line boxes each occurrence of `words` takes on the screen. */
const lineBoxes = (scope: Locator, words: string) =>
  scope.evaluate((root, needle) => {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const counts: number[] = [];
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const at = (node.textContent ?? '').replace(/\s/gu, ' ').indexOf(needle);
      if (at === -1) continue;
      const range = root.ownerDocument.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + needle.length);
      const boxes = range.getClientRects().length;
      if (boxes > 0) counts.push(boxes);
    }
    return counts;
  }, words);

/** The cards and columns whose content spills past their own width. */
const spilling = (report: Locator) =>
  report.evaluate((root) =>
    [...root.querySelectorAll('article, dl')]
      .filter((box) => box.clientWidth > 0 && box.scrollWidth > box.clientWidth + 1)
      .map((box) => box.textContent.slice(0, 80)),
  );

const axeViolations = async (page: Page) =>
  (
    await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
  ).violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)]);

async function expectSoundReport(page: Page) {
  const report = page.getByRole('article', { name: 'Relatório da família' });
  await expect(report).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const style of ['Dossiê', 'Painel', 'Jornada']) {
      await report.getByRole('button', { name: style }).click();
      expect(await horizontalOverflow(page), `${style} at ${String(width)}`).toBe(0);
      expect(await spilling(report), `${style} at ${String(width)}`).toEqual([]);
      const amounts = await lineBoxes(report, 'ARS 100.000,00');
      expect(amounts.length, `${style} at ${String(width)}`).toBeGreaterThan(0);
      expect(amounts, `${style} at ${String(width)}`).toEqual(amounts.map(() => 1));
    }
  }
  await report.getByRole('button', { name: 'Dossiê' }).click();
  await expect(report.getByText('2 anos a 2 anos')).toHaveCount(0);
  await expect(
    report.getByText('2 anos', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  // The report index on a phone is one row: what it holds past the edge is announced and reachable.
  await page.setViewportSize({ width: 390, height: 900 });
  const index = report.getByRole('navigation', { name: 'Neste relatório' });
  const entries = index.getByRole('link');
  const tops = await entries.evaluateAll((links) => links.map((a) => a.getBoundingClientRect().y));
  expect(new Set(tops).size).toBe(1);
  await expect(index.locator('[data-more-edge="end"]')).toBeVisible();
  expect(await sliverPastEdges(index)).toBe(0);
  await entries.last().click();
  await expect(entries.last()).toHaveAttribute('aria-current', 'location');
  await expect(report.getByRole('heading', { name: 'Próximos passos' })).toBeFocused();

  // Every page stays reachable, each with the day it was read, and no line repeats.
  await page.setViewportSize({ width: 1440, height: 900 });
  await report.getByRole('button', { name: 'Regras e fontes' }).first().click();
  const sources = report.getByRole('list', { name: 'Fontes' }).filter({ visible: true }).first();
  await expect(sources.getByRole('link')).toHaveCount(2);
  expect(
    await sources
      .getByRole('link')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href'))),
  ).toEqual([page1, page2]);
  await expect(sources.getByText('conferida em 20/11/2026')).toBeVisible();
  await expect(sources.getByText('conferida em 25/11/2026')).toBeVisible();
  // A page read on another day starts below the earlier day, never beside it.
  const earlier = await sources.getByText('conferida em 20/11/2026').boundingBox();
  const later = await sources.getByRole('link').nth(1).boundingBox();
  expect(later?.y).toBeGreaterThanOrEqual((earlier?.y ?? 0) + (earlier?.height ?? 0) - 1);
  // The ticket's screens hold in every style, in both modes of the default theme.
  for (const style of ['Painel', 'Jornada', 'Dossiê']) {
    await report.getByRole('button', { name: style }).click();
    for (const mode of ['dark', 'light']) {
      await page.locator('html').evaluate((html, value) => {
        html.dataset['mode'] = value;
      }, mode);
      expect(await axeViolations(page), `${style} ${mode}`).toEqual([]);
    }
  }
}

test('keeps a report’s values inside its cards and groups its sources', async ({ page }) => {
  test.setTimeout(120_000);
  const problems = watchProblems(page);
  await signedIn(page);
  await answerReports(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto(`${databaseServer.origin}/report?id=${reportId}`);
  await expectSoundReport(page);
  await page.goto(`${databaseServer.origin}/shared-report?id=${reportId}`);
  await expectSoundReport(page);
  expect(problems).toEqual([]);
});

test('lists the reports with their actions on one line', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await answerReports(page);
  await page.goto(`${databaseServer.origin}/reports`);
  // 1280 px is the narrowest desktop: the list beside the panel is still a table there.
  for (const width of [...widths, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    if (width >= 1280) await expect(page.getByRole('table').first()).toBeVisible();
    const share = page
      .getByRole('button', { name: /^Compartilhar o relatório / })
      .filter({ visible: true });
    const remove = page
      .getByRole('button', { name: /^Excluir o relatório / })
      .filter({ visible: true });
    await expect(share).toHaveCount(1);
    expect((await share.boundingBox())?.y, String(width)).toBe((await remove.boundingBox())?.y);
    expect(await horizontalOverflow(page), String(width)).toBe(0);
    expect(await axeViolations(page), String(width)).toEqual([]);
    const rewrite = page
      .getByRole('button', { name: 'Escrever de novo' })
      .filter({ visible: true });
    expect(await lineBoxes(rewrite, 'Escrever de novo'), String(width)).toEqual([1]);
    // The share dialog opened from the list wraps its own text.
    await share.click();
    const dialog = page.getByRole('dialog', { name: 'Compartilhar o relatório' });
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((box) =>
        [...box.querySelectorAll('p')]
          .map((text) => ({
            text: text.textContent.slice(0, 40),
            over: text.scrollWidth - text.clientWidth,
            past: Math.round(
              text.getBoundingClientRect().right - box.getBoundingClientRect().right,
            ),
            space: getComputedStyle(text).whiteSpace,
          }))
          .filter(({ over, past }) => over > 0 || past > 0),
      ),
      String(width),
    ).toEqual([]);
    await dialog.getByRole('button', { name: 'Pronto' }).click();
  }
  expect(problems).toEqual([]);
});
