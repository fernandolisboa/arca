import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signedIn } from './case-accounts.js';
import { linkAccounts, resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

const axeTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const violations = async (page: Page) =>
  (await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations.map(({ id, nodes }) => [
    id,
    nodes.map((node) => node.target),
  ]);

// A family report shared with a chosen member of the case (#568), on the scripted strategist the
// e2e server runs, so no test spends credit: the member finds it in "Relatórios" and reads it
// signed in, with no link, until the author takes the access away.
test('shares a report with another member, who reads it until the access is taken away', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const problems = watchProblems(page);
  const ana = await signedIn(page);
  const brunoContext = await browser.newContext();
  const brunoPage = await brunoContext.newPage();
  const bruno = await signedIn(brunoPage);
  await linkAccounts(ana, bruno);

  await page.goto(`${databaseServer.origin}/family`);
  await page.getByLabel('Seu nome').fill('Ana');
  await page.getByRole('button', { name: 'Começar o caso' }).click();
  await expect(page.getByText('Ana (você)')).toBeVisible();
  const joined = await page.request.post(`${databaseServer.origin}/v1/case/members`, {
    headers: { origin: databaseServer.origin },
    data: { accountId: bruno, displayName: 'Bruno' },
  });
  expect(joined.status()).toBe(200);

  await page.goto(`${databaseServer.origin}/family/intake`);
  await page
    .getByLabel('O relato da sua família')
    .fill('Queremos morar juntos perto do mar e abrir um pequeno negócio.');
  await page.getByRole('button', { name: 'Salvar o relato' }).click();
  await page.goto(`${databaseServer.origin}/reports?write=true`);
  await page.getByRole('button', { name: 'Escrever o relatório' }).click();
  const report = page.getByRole('article', { name: 'Relatório da família' });
  await expect(report).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('Só você')).toBeVisible();

  await page.getByRole('button', { name: 'Compartilhar', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Compartilhar o relatório' });
  await expect(
    dialog.getByText('Quem você escolher lê o relatório inteiro', { exact: false }),
  ).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await dialog.getByLabel('Bruno').check();
  await expect(dialog.getByLabel('Bruno')).toBeChecked();
  await expect(dialog.getByLabel('Bruno')).toBeEnabled();
  await dialog.getByRole('button', { name: 'Pronto' }).click();
  await expect(page.getByText('Compartilhado com Bruno')).toBeVisible();
  const reportId = new URL(page.url()).searchParams.get('id') ?? '';

  // Bruno finds it among the reports shared with him and reads it as written, with no actions.
  await brunoPage.goto(`${databaseServer.origin}/reports`);
  const shared = brunoPage.getByRole('region', { name: 'Compartilhados com você' });
  await shared.getByRole('link').filter({ visible: true }).first().click();
  await brunoPage.waitForURL((url) => url.pathname === '/shared-report');
  const read = brunoPage.getByRole('article', { name: 'Relatório da família' });
  await expect(read).toBeVisible();
  await expect(brunoPage.getByText('Escrito por Ana em', { exact: false })).toBeVisible();
  await expect(read.getByRole('button', { name: 'Colocar no plano' })).toHaveCount(0);
  await expect(brunoPage.getByRole('button', { name: 'Compartilhar', exact: true })).toHaveCount(0);
  await expect(brunoPage.getByRole('button', { name: 'Imprimir', exact: true })).toBeVisible();
  await expect(brunoPage.getByRole('button', { name: 'Baixar', exact: true })).toBeVisible();
  expect(await violations(brunoPage)).toEqual([]);

  // Ana takes the access away from her list; Bruno loses the report at once.
  await page.goto(`${databaseServer.origin}/reports`);
  await expect(page.getByText('Compartilhado com Bruno').filter({ visible: true })).toBeVisible();
  await page
    .getByRole('button', { name: /^Compartilhar o relatório / })
    .filter({ visible: true })
    .first()
    .click();
  const again = page.getByRole('dialog', { name: 'Compartilhar o relatório' });
  await again.getByLabel('Bruno').uncheck();
  await expect(again.getByLabel('Bruno')).not.toBeChecked();
  await expect(again.getByLabel('Bruno')).toBeEnabled();
  await again.getByRole('button', { name: 'Pronto' }).click();
  await expect(page.getByText('Só você').filter({ visible: true })).toBeVisible();

  await brunoPage.goto(`${databaseServer.origin}/shared-report?id=${reportId}`);
  await expect(
    brunoPage.getByText('Este relatório não existe mais, ou não está mais compartilhado com você.'),
  ).toBeVisible();
  await brunoPage.goto(`${databaseServer.origin}/reports`);
  await expect(
    brunoPage.getByText('Ninguém compartilhou um relatório com você ainda.'),
  ).toBeVisible();
  await brunoContext.close();
  expect(problems).toEqual([]);
});
