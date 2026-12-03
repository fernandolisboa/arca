import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { family, signedIn } from './case-accounts.js';
import { horizontalOverflow } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

// The family report (#565) on the scripted strategist the e2e server runs: it reads only the
// request and calls no model, so no test spends credit.
test('writes a family report from the brief, adopts its strategy and lists it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);

  await page.goto(`${databaseServer.origin}/family/intake`);
  await page
    .getByLabel('O relato da sua família')
    .fill('Queremos morar juntos perto do mar e abrir um pequeno negócio.');
  await page.getByRole('button', { name: 'Salvar o relato' }).click();
  await page.getByRole('link', { name: 'Pedir o relatório da família' }).click();

  await expect(page.getByRole('heading', { level: 2, name: 'Relatórios' })).toBeVisible();
  await expect(page.getByText('Nenhum relatório ainda')).toBeVisible();
  await page.getByRole('radio', { name: /^Painel/ }).check();
  await page.getByRole('button', { name: 'Escrever o relatório' }).click();

  const report = page.getByRole('article', { name: 'Relatório da família' });
  await expect(report).toBeVisible({ timeout: 90_000 });
  await expect(
    report.getByText('Os argumentos foram escritos por uma IA', { exact: false }).first(),
  ).toBeVisible();
  await expect(report.getByText('A família quer se mudar junta.').first()).toBeVisible();
  await expect(report.getByText('Leitura do Arca').first()).toBeVisible();

  // The reader switches the style without writing a new report.
  await report.getByRole('button', { name: 'Dossiê' }).click();
  await expect(report.getByRole('navigation', { name: 'Neste relatório' })).toBeVisible();
  await report.getByRole('button', { name: 'Jornada' }).click();

  expect(await horizontalOverflow(page)).toBe(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id: rule, nodes }) => [rule, nodes.map((node) => node.target)])).toEqual(
    [],
  );

  await report.getByRole('button', { name: 'Colocar no plano' }).first().click();
  await expect(
    report.getByText('Pronto: a estratégia está no plano da família.').first(),
  ).toBeVisible();
  await report.getByRole('link', { name: 'Abrir o plano' }).first().click();
  await expect(page.getByRole('heading', { level: 2, name: 'Plano da família' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Etapa 1' })).toBeVisible();

  await page.goto(`${databaseServer.origin}/reports`);
  const listed = page.getByRole('link', { name: 'Ana vai primeiro' }).first();
  await expect(listed).toBeVisible();
  await expect(page.getByText('Em dia').filter({ visible: true }).first()).toBeVisible();
  await listed.click();
  await expect(page.getByRole('article', { name: 'Relatório da família' })).toBeVisible();

  await page.goto(`${databaseServer.origin}/reports`);
  await page.getByRole('button', { name: 'Excluir o relatório Ana vai primeiro' }).first().click();
  await page.getByRole('button', { name: 'Excluir', exact: true }).first().click();
  await expect(page.getByText('Nenhum relatório ainda')).toBeVisible();
  expect(problems).toEqual([]);
});
