import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { family, signedIn } from './case-accounts.js';
import { horizontalOverflow } from './layouts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

/** A synthetic summary: a named investment, an unnamed joint account and two incomes. */
const summary = (investmentMinor: number) => ({
  format: 'feudo-arca-summary',
  version: 1,
  generatedAt: '2026-12-10T12:00:00.000Z',
  positions: [
    {
      reference: 'example-investment',
      kind: 'investment',
      productType: 'CDB',
      institution: 'Banco Exemplo',
      name: 'Reserva',
      balanceMinor: investmentMinor,
      currency: 'BRL',
      readOn: '2026-12-10',
      joint: false,
    },
    {
      reference: 'example-joint',
      kind: 'cash',
      productType: null,
      institution: null,
      name: null,
      balanceMinor: 845_000,
      currency: 'BRL',
      readOn: '2026-12-09',
      joint: true,
    },
  ],
  incomes: [
    {
      category: 'income.salary',
      monthlyAverageMinor: 920_000,
      currency: 'BRL',
      months: ['2026-09', '2026-10', '2026-11'],
    },
    {
      category: 'income.other',
      monthlyAverageMinor: 30_000,
      currency: 'BRL',
      months: ['2026-09', '2026-10', '2026-11'],
    },
  ],
});

async function choose(page: Page, button: string, content: unknown) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (
    await chooser
  ).setFiles({
    name: 'resumo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(content)),
  });
}

const first = 'Escolher o arquivo do Feudo';

const line = (page: Page, name: string) => page.getByRole('listitem', { name, exact: true });

test('a person checks a Feudo summary, saves it, and a newer file updates it', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await family(page);
  // The way in is the finances step of the questionnaire.
  await page.goto(`${databaseServer.origin}/family/questions?question=incomes`);
  await page.getByRole('link', { name: 'Importar do Feudo' }).click();

  await choose(page, first, { format: 'other' });
  await expect(page.getByRole('alert')).toContainText('Este não é um resumo do Feudo.');

  await choose(page, first, summary(4_200_000));
  const investment = line(page, 'Banco Exemplo · Reserva');
  const joint = line(page, 'Conta 1');
  await expect(investment).toContainText('R$ 42.000,00');
  await expect(joint).toContainText('Conta conjunta');
  // A joint account asks for the share, and a kind with no suggestion must be chosen.
  await joint.getByLabel('Sua parte (%)').fill('50');
  const other = line(page, 'Outras rendas');
  await other.getByLabel('Tipo de renda').selectOption({ label: 'Renda passiva' });
  expect(await horizontalOverflow(page)).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Salvar no meu caso' }).click();
  await expect(page.getByRole('status')).toContainText('4 linhas entraram no caso.');

  await choose(page, first, summary(4_500_000));
  await expect(investment).toContainText('Atualiza o que você importou antes');
  await expect(line(page, 'Salário')).toContainText('Igual à última importação');
  await expect(page.getByText('Investimentos: R$ 42.000,00')).toBeVisible();
  await page.getByRole('button', { name: 'Salvar no meu caso' }).click();
  await expect(page.getByRole('status')).toContainText('entraram no caso.');

  await choose(page, first, summary(4_500_000));
  await expect(page.getByText('Investimentos: R$ 45.000,00')).toBeVisible();
  // Updated in place: still one investment and one account among the case's assets.
  await expect(page.getByText(/^Investimentos: R\$/)).toHaveCount(1);
  await expect(page.getByText(/^Dinheiro em conta: R\$/)).toHaveCount(1);
  expect(problems).toEqual([]);
});
