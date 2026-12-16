import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signedIn } from './case-accounts.js';
import { resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

// The family brief (ADR-0043) and the facts read from it on the scripted model the e2e server
// asks for (spec 0008, R4): the writer and one child, born in the first year the text states.
// Synthetic people only.
test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

const story = 'Minha filha nasceu em 2015 e tem cidadania italiana.';

test('keeps the brief, then saves the facts the member kept from it', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await page.goto(`${databaseServer.origin}/family`);
  await page.getByLabel('Seu nome').fill('Ana');
  await page.getByRole('button', { name: 'Começar o caso' }).click();
  await expect(page.getByText('Ana (você)')).toBeVisible();

  // With only the member in the case and no brief, the home leads with the story.
  await page.goto(databaseServer.origin);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Conte a história da sua família' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Prefere ir direto ao questionário?' }),
  ).toHaveAttribute('href', '/family/questions');
  await page.getByRole('link', { name: 'Escrever o relato' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Relato da família' })).toBeVisible();

  const brief = page.getByLabel('O relato da sua família');
  await brief.fill(story);
  await page.getByRole('button', { name: 'Salvar o relato' }).click();
  await expect(page.getByText('Relato salvo.')).toBeVisible();

  // The brief is kept: a reload finds it, and the home now offers to edit it.
  await page.reload();
  await expect(brief).toHaveValue(story);
  await page.goto(databaseServer.origin);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Responder ao questionário' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Editar o relato' }).click();
  await expect(brief).toHaveValue(story);

  // An unsaved edit holds the facts back until it is saved.
  await brief.fill(`${story} `.repeat(2).trim());
  const facts = page.getByRole('button', { name: 'Pedir ao Arca os fatos do relato' });
  await expect(facts).toBeDisabled();
  await brief.fill(story);
  await facts.click();

  // The writer is the member's own person, with nothing new to say, so only the child is
  // asked about.
  await expect(page.getByRole('region', { name: 'Ana' })).toHaveCount(0);
  const child = page.getByRole('region', { name: 'Pessoa nova (filho ou filha)' });
  await expect(child.getByRole('radio', { name: 'Sim, é alguém novo' })).toBeChecked();
  const save = page.getByRole('button', { name: 'Salvar no caso' });
  await expect(save).toBeDisabled();
  await expect(page.getByText('Dê um nome a cada pessoa nova para salvar.')).toBeVisible();
  await child.getByLabel('Nome', { exact: true }).fill('Bia');

  const bia = page.getByRole('region', { name: 'Bia' });
  await expect(bia.getByRole('checkbox', { name: 'Nascimento de Bia: 2015.' })).toBeChecked();
  await expect(bia.getByRole('checkbox', { name: 'Cidadania de Bia: Itália.' })).toBeChecked();
  const whole = bia.getByRole('checkbox', { name: /todas as cidadanias de Bia/ });
  await expect(whole).not.toBeChecked();
  await whole.check();
  await expect(
    page
      .getByRole('region', { name: 'Vínculos' })
      .getByRole('checkbox', { name: 'Ana é mãe ou pai de Bia.' }),
  ).toBeChecked();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
  await save.click();

  await expect(page.getByRole('heading', { level: 2, name: 'Questionário' })).toBeVisible();
  await page.getByRole('button', { name: 'Ver o resumo do caso' }).click();
  await expect(page.getByText(/^Nascimento de Bia: 2015/)).toBeVisible();
  await expect(page.getByText('Cidadania de Bia: Itália.')).toBeVisible();
  await expect(page.getByText(/^Ana é mãe ou pai de Bia/)).toBeVisible();
  expect(problems).toEqual([]);
});

test('deletes the brief, and the home asks for it again', async ({ page }) => {
  const problems = watchProblems(page);
  await signedIn(page);
  await page.goto(`${databaseServer.origin}/family`);
  await page.getByLabel('Seu nome').fill('Caio');
  await page.getByRole('button', { name: 'Começar o caso' }).click();
  await expect(page.getByText('Caio (você)')).toBeVisible();
  await page.goto(`${databaseServer.origin}/family/intake`);
  const brief = page.getByLabel('O relato da sua família');
  await brief.fill('Queremos abrir um negócio da família fora do Brasil.');
  await page.getByRole('button', { name: 'Salvar o relato' }).click();
  await expect(page.getByText('Relato salvo.')).toBeVisible();

  await page.getByRole('button', { name: 'Apagar o relato' }).click();
  await page.getByRole('button', { name: 'Apagar', exact: true }).click();
  await expect(page.getByText('Relato apagado.')).toBeVisible();
  await expect(brief).toHaveValue('');
  await page.reload();
  await expect(brief).toHaveValue('');
  await page.goto(databaseServer.origin);
  await expect(
    page.getByRole('heading', { level: 3, name: 'Conte a história da sua família' }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});
