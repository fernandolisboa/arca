import { expect, test } from '@playwright/test';
import { signedIn } from './case-accounts.js';
import { linkAccounts, resetRateLimits } from './postgres/accounts.js';
import { watchProblems } from './problems.js';
import { databaseServer } from './servers.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');
test.beforeAll(async () => {
  await resetRateLimits();
});

/**
 * Query tells its observers on a zero timeout, which a busy machine runs after React's next
 * render: a form must not start over from answers its screen has yet to receive.
 */
function lateZeroTimeouts(): void {
  const original = window.setTimeout.bind(window);
  window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) =>
    original(
      handler,
      delay === undefined || delay === 0 ? 100 : delay,
      ...rest,
    )) as typeof setTimeout;
}

// ADR-0045: a member gives an initial answer for another adult, who sees who answered it, then
// suggests a change, which the other accepts.
test('answers a question for another member, who sees it as theirs to confirm', async ({
  page,
  browser,
}) => {
  const problems = watchProblems(page);
  const ana = await signedIn(page);
  const brunoContext = await browser.newContext();
  const brunoPage = await brunoContext.newPage();
  const bruno = await signedIn(brunoPage);
  await linkAccounts(ana, bruno);
  await brunoContext.addInitScript(lateZeroTimeouts);

  await page.goto(`${databaseServer.origin}/family`);
  await page.getByLabel('Seu nome').fill('Ana');
  await page.getByRole('button', { name: 'Começar o caso' }).click();
  await expect(page.getByText('Ana (você)')).toBeVisible();
  const joined = await page.request.post(`${databaseServer.origin}/v1/case/members`, {
    headers: { origin: databaseServer.origin },
    data: { accountId: bruno, displayName: 'Bruno' },
  });
  expect(joined.status()).toBe(200);

  // Bruno saves his first step without answering: a question he left blank stays open to Ana.
  await brunoPage.goto(`${databaseServer.origin}/family/questions`);
  await brunoPage
    .getByRole('form', { name: 'Dados básicos' })
    .getByRole('button', { name: 'Salvar e ir para Estudos e idiomas' })
    .click();
  await expect(brunoPage.getByRole('form', { name: 'Estudos e idiomas' })).toBeVisible();

  await page.goto(`${databaseServer.origin}/family/questions`);
  const people = page.getByRole('navigation', { name: 'Respostas de' });
  await people.getByRole('button', { name: /^Bruno/ }).click();
  await expect(
    page.getByText('Você está respondendo por Bruno. Onde Bruno ainda não respondeu'),
  ).toBeVisible();
  const basics = page.getByRole('form', { name: 'Dados básicos' });
  const born = basics.getByRole('group', { name: 'Quando Bruno nasceu?' });
  await born.getByLabel('Ano').fill('1984');
  await basics.getByRole('button', { name: 'Salvar e ir para Estudos e idiomas' }).click();
  await expect(page.getByRole('form', { name: 'Estudos e idiomas' })).toBeVisible();
  await page
    .getByRole('form', { name: 'Estudos e idiomas' })
    .getByRole('button', { name: 'Voltar' })
    .click();
  await expect(page.getByText('Respondida por você')).toBeVisible();

  // Bruno sees Ana's answer as his initial answer, and saving it makes it his.
  await brunoPage.goto(`${databaseServer.origin}/family/questions`);
  const his = brunoPage.getByRole('form', { name: 'Dados básicos' });
  await expect(his.getByText('Respondida por Ana')).toBeVisible();
  await expect(
    his.getByRole('group', { name: 'Quando Bruno nasceu?' }).getByLabel('Ano'),
  ).toHaveValue('1984');
  await his.getByRole('button', { name: 'Salvar e ir para Estudos e idiomas' }).click();
  await expect(brunoPage.getByRole('form', { name: 'Estudos e idiomas' })).toBeVisible();
  await brunoPage
    .getByRole('form', { name: 'Estudos e idiomas' })
    .getByRole('button', { name: 'Voltar' })
    .click();
  await expect(brunoPage.getByRole('form', { name: 'Dados básicos' })).toBeVisible();
  await expect(brunoPage.getByText('Respondida por Ana')).toHaveCount(0);

  // #596: once Bruno answered, Ana's new answer is a suggestion he accepts.
  await page.reload();
  await people.getByRole('button', { name: /^Bruno/ }).click();
  const again = page.getByRole('form', { name: 'Dados básicos' });
  await again.getByRole('group', { name: 'Quando Bruno nasceu?' }).getByLabel('Ano').fill('1985');
  await again.getByRole('button', { name: 'Salvar e ir para Estudos e idiomas' }).click();
  await page
    .getByRole('form', { name: 'Estudos e idiomas' })
    .getByRole('button', { name: 'Voltar' })
    .click();
  // Without Bruno's share, Ana cannot tell he had answered: she sees her own answer, to withdraw.
  await expect(page.getByRole('button', { name: 'Retirar minha sugestão' })).toBeVisible();

  await brunoPage.reload();
  await expect(
    brunoPage
      .getByRole('navigation', { name: 'Respostas de' })
      .getByText('1 resposta para conferir'),
  ).toBeVisible();
  const suggested = brunoPage
    .getByRole('form', { name: 'Dados básicos' })
    .getByRole('region', { name: 'Sugestão de Ana' });
  await suggested.getByRole('button', { name: 'Aceitar' }).click();
  await expect(brunoPage.getByText('Sugestão aceita. A resposta agora é sua.')).toBeVisible();
  await expect(
    brunoPage
      .getByRole('form', { name: 'Dados básicos' })
      .getByRole('group', { name: 'Quando Bruno nasceu?' })
      .getByLabel('Ano'),
  ).toHaveValue('1985');
  await expect(brunoPage.getByRole('region', { name: 'Sugestão de Ana' })).toHaveCount(0);

  await brunoContext.close();
  expect(problems).toEqual([]);
});
