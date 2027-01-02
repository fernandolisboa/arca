import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  createdPrfCredential,
  newCredential,
  virtualAuthenticator,
  withoutAutofill,
} from './passkeys.js';
import {
  addRecipientRow,
  linkAccounts,
  recordEvent,
  resetRateLimits,
  restoreSharingState,
  seedAccount,
  seedPasskey,
  sharingStateOf,
} from './postgres/accounts.js';
import { reportViolations, watchProblems, withoutCutConnections } from './problems.js';
import { databaseServer } from './servers.js';
import { expectAccessible } from './accessible.js';
import { addFile, keepSecret, opened, scrypt, setUp } from './vault-steps.js';

test.skip(!databaseServer.enabled, 'needs ARCA_E2E_DATABASE and a Postgres (see README)');

test.beforeEach(async ({ page }) => {
  // Together these journeys sign in more often than one address may in an hour.
  await resetRateLimits();
  await reportViolations(page);
  await withoutAutofill(page);
});

async function signIn(page: Page, email: string) {
  await page.goto(`${databaseServer.origin}/sign-in`);
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${email}.`)).toBeVisible();
}

async function openVaultPage(page: Page) {
  await page.goto(`${databaseServer.origin}/`);
  await page.getByRole('link', { name: 'Abrir o cofre' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Cofre' })).toBeVisible();
}

async function signOutAndIn(page: Page, email: string) {
  await page.goto(`${databaseServer.origin}/enroll#${'A'.repeat(43)}`);
  await page.getByRole('button', { name: 'Sair desta conta' }).click();
  await signIn(page, email);
}

/** The account part of the kit: shown, kept and confirmed. */
async function keepAccountCode(page: Page, button: string) {
  await page.goto(`${databaseServer.origin}/recovery-kit`);
  await page.getByRole('button', { name: button }).click();
  await expect(page.getByRole('group', { name: 'Código de recuperação' })).toBeVisible();
  await page.getByLabel('Guardei o código num lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
}

test('with PRF, the passkey seals and opens the vault, which stays only in memory', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);

  const { upload } = await setUp(page);
  const body = upload.postDataJSON() as {
    passkeyEnvelopes: { credentialId: string }[];
    recoveryEnvelope: string;
  };
  expect(body.passkeyEnvelopes.map(({ credentialId }) => credentialId)).toEqual([
    credential.credentialId,
  ]);

  await page.getByRole('button', { name: 'Fechar o cofre' }).click();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(opened(page)).toBeVisible();

  // A reload drops the identity: it lives in memory only.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Abrir o cofre' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(opened(page)).toBeVisible();
  expect(problems).toEqual([]);
});

test('asks before signing out over a vault secret not saved yet', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  await page.getByRole('button', { name: 'Criar meu cofre' }).click();
  const secret = page.getByRole('group', { name: 'Segredo de recuperação do cofre' });
  await expect(secret).toBeVisible(scrypt);

  const leave = page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('button', { name: 'Sair', exact: true });
  const question = page.getByRole('dialog', {
    name: 'Você ainda não guardou o segredo do cofre',
  });
  await leave.click();
  await expect(question).toBeVisible();
  await expectAccessible(page);
  await question.getByRole('button', { name: 'Voltar e guardar' }).click();
  await expect(question).toBeHidden();
  await expect(secret).toBeVisible();

  // The secret leaves the screen with the account, not when the API confirms there is no session.
  const answerSession = Promise.withResolvers<undefined>();
  await page.route('**/v1/session', async (route) => {
    await answerSession.promise;
    await route.fallback();
  });
  await leave.click();
  // Pressing Back while "Sair" is asking does not turn it into only leaving the page.
  await page.evaluate(() => {
    history.back();
  });
  await expect(page).not.toHaveURL(/\/vault$/);
  await question.getByRole('button', { name: 'Sair assim mesmo' }).click();
  await expect(secret).toHaveCount(0);
  answerSession.resolve(undefined);
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Entrar', exact: true }),
  ).toBeVisible();
  await expect(secret).toHaveCount(0);
});

/**
 * A dialog's `close` event comes after `close()` returns, and later still on a busy machine: by
 * then the same question may already be open again, for the next page change.
 */
function lateDialogClose(): void {
  const late = new WeakSet<Event>();
  window.addEventListener(
    'close',
    (event) => {
      if (late.has(event)) return;
      event.stopImmediatePropagation();
      const again = new Event('close');
      late.add(again);
      const { target } = event;
      window.setTimeout(() => target?.dispatchEvent(again), 500);
    },
    true,
  );
}

test('asks before leaving the page over a vault secret not saved yet', async ({ page }) => {
  await page.addInitScript(lateDialogClose);
  await page.setViewportSize({ width: 1440, height: 900 });
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  await page.getByRole('button', { name: 'Criar meu cofre' }).click();
  const secret = page.getByRole('group', { name: 'Segredo de recuperação do cofre' });
  await expect(secret).toBeVisible(scrypt);
  const shown = await secret.innerText();
  const vaultUrl = `${databaseServer.origin}/vault`;

  const question = page.getByRole('dialog', {
    name: 'Você ainda não guardou o segredo do cofre',
  });
  const home = page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Início', exact: true });
  await home.click();
  await question.getByRole('button', { name: 'Voltar e guardar' }).click();
  await expect(question).toBeHidden();
  await expect(page).toHaveURL(vaultUrl);

  await page.evaluate(() => {
    history.back();
  });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(page).toHaveURL(vaultUrl);

  // A reload gets the browser's own question; staying keeps the secret.
  const asked = page.waitForEvent('dialog');
  await page.evaluate(() => {
    setTimeout(() => {
      location.reload();
    });
  });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  expect(await secret.innerText()).toBe(shown);

  // A "Sair" answered "stay" is forgotten, even by a question that opens before its late `close`.
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('button', { name: 'Sair', exact: true })
    .click();
  await question.getByRole('button', { name: 'Voltar e guardar' }).click();
  await home.click();
  await question.getByRole('button', { name: 'Sair assim mesmo' }).click();
  await expect(page).toHaveURL(`${databaseServer.origin}/`);
  await expect(question).toBeHidden();
  // Only the page was left, not the account, and nothing asks any more.
  await openVaultPage(page);
  await expect(page.getByRole('button', { name: 'Abrir o cofre' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('keeps making the secret when the vault status fails meanwhile', async ({ page }) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);

  const answer = Promise.withResolvers<undefined>();
  let sent = false;
  let failures = 0;
  await page.route(
    (url) => url.pathname === '/v1/vault',
    async (route) => {
      if (route.request().method() === 'POST') {
        sent = true;
        await answer.promise;
        return route.fallback();
      }
      failures += 1;
      return route.abort('connectionreset');
    },
  );
  const create = page.getByRole('button', { name: 'Criar meu cofre' });
  await create.click();
  await expect.poll(() => sent, scrypt).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => failures).toBeGreaterThan(0);
  // The query has taken the failure in once the page has had time to draw it.
  await page.waitForTimeout(500);
  await expect(create).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByText(/^Não conseguimos ver o seu cofre agora\./)).toHaveCount(0);

  answer.resolve(undefined);
  await expect(page.getByRole('group', { name: 'Segredo de recuperação do cofre' })).toBeVisible();
  expect(withoutCutConnections(problems)).toEqual([]);
});

test('keeps the secret on screen when the vault status fails right after it', async ({ page }) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  const create = page.getByRole('button', { name: 'Criar meu cofre' });
  await expect(create).toBeVisible();

  const vaultStatus = (url: URL) => url.pathname === '/v1/vault';
  let failures = 0;
  await page.route(vaultStatus, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    failures += 1;
    return route.abort('connectionreset');
  });
  await create.click();
  await expect.poll(() => failures, scrypt).toBeGreaterThan(0);
  const secret = page.getByRole('group', { name: 'Segredo de recuperação do cofre' });
  await expect(secret).toBeVisible();
  const shown = await secret.innerText();

  // Coming back to the tab asks again, and fails again.
  const before = failures;
  const comeBack = () => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await comeBack();
  await expect.poll(() => failures).toBeGreaterThan(before);
  await expect(page.getByText(/^Não conseguimos ver o seu cofre agora\./)).toHaveCount(0);
  expect(await secret.innerText()).toBe(shown);

  await page.unroute(vaultStatus);
  const answered = page.waitForResponse((response) => vaultStatus(new URL(response.url())));
  await comeBack();
  await answered;
  await keepSecret(page);
  expect(withoutCutConnections(problems)).toEqual([]);
});

test('signing out from the menu closes the open vault', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);

  const menu = page.getByRole('navigation', { name: 'Navegação principal' });
  await menu.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByRole('main').getByRole('link', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${email}.`)).toBeVisible();
  // The same document all along, so only the sign-out can have closed it.
  await menu.getByRole('link', { name: 'Cofre', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Abrir o cofre' })).toBeVisible();
  await expect(opened(page)).toHaveCount(0);
});

test('keeps documents encrypted on the server, and changes one only after a vault_write step-up', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId, { confirmed: true });
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);
  await expect(
    page.getByRole('heading', { name: 'O cofre está vazio', exact: true }),
  ).toBeVisible();

  const fileName = 'certidao-exemplo.txt';
  const contents = 'synthetic birth certificate';
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && response.url().endsWith('/v1/vault/documents'),
  );
  const stored = page.waitForRequest((request) => request.method() === 'PUT');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Adicionar documento' }).click();
  await (
    await chooser
  ).setFiles({ name: fileName, mimeType: 'text/plain', buffer: Buffer.from(contents) });
  await expect(page.getByText('Documento guardado no cofre.')).toBeVisible();

  // The server sees neither the name nor the contents: only age ciphertext.
  const createRequest = (await created).request().postData() ?? '';
  expect(createRequest).not.toContain('certidao');
  const { documentId } = (await (await created).json()) as { documentId: string };
  const upload = (await stored).postDataBuffer() ?? Buffer.alloc(0);
  expect(upload.subarray(0, 21).toString()).toBe('age-encryption.org/v1');
  expect(upload.toString('latin1')).not.toContain(contents);

  const documents = page.getByRole('list', { name: 'Documentos' });
  await expect(documents.getByText(fileName)).toBeVisible();
  await expectAccessible(page);

  const download = page.waitForEvent('download');
  await documents.getByRole('button', { name: 'Baixar' }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe(fileName);
  const path = await saved.path();
  expect(await readFile(path, 'utf8')).toBe(contents);

  // The vault_unlock window alone changes nothing (spec 0005, R4).
  const refused = await page.request.post(`${databaseServer.origin}/v1/vault/documents/delete`, {
    headers: { origin: databaseServer.origin },
    data: { documentIds: [documentId] },
  });
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toEqual({ error: { code: 'step_up_required' } });
  const replace = await page.request.post(`${databaseServer.origin}/v1/vault/documents/replace`, {
    headers: { origin: databaseServer.origin },
    data: {
      recipient: `age1pq1${'q'.repeat(80)}`,
      recipients: [],
      documents: [{ documentId, size: 64, sha256: 'A'.repeat(43), label: 'AAAA' }],
    },
  });
  expect(replace.status()).toBe(403);
  expect(await replace.json()).toEqual({ error: { code: 'step_up_required' } });
  await page.reload();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(documents.getByText(fileName)).toBeVisible();
  const unchanged = page.waitForEvent('download');
  await documents.getByRole('button', { name: 'Baixar' }).click();
  expect(await readFile(await (await unchanged).path(), 'utf8')).toBe(contents);

  await documents.getByRole('button', { name: 'Apagar' }).click();
  await expect(page.getByText('Documento apagado.')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'O cofre está vazio', exact: true }),
  ).toBeVisible();
  expect(problems).toEqual([]);
});

test('files documents under countries: added there, brought from the vault, used in two countries', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId, { confirmed: true });
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);

  const add = async (name: string) => {
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/v1/vault/documents'),
    );
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Adicionar documento' }).click();
    await (
      await chooser
    ).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(`synthetic ${name}`) });
    await expect(page.getByText('Documento guardado no cofre.')).toBeVisible();
    return (await created).request().postDataJSON() as { country?: string };
  };
  const passport = 'passaporte-exemplo.txt';
  const certificate = 'certidao-exemplo.txt';
  expect((await add(passport)).country).toBeUndefined();

  await page.getByRole('button', { name: 'Escolher um país' }).click();
  const picker = page.getByRole('dialog', { name: 'Separar documentos para qual país?' });
  await picker.getByRole('searchbox').fill('Portugal');
  await picker.getByRole('button', { name: 'Portugal', exact: true }).click();
  await expect(page.getByRole('heading', { level: 4, name: 'Portugal' })).toBeVisible();
  await expect(page.getByText(/^Nenhum documento neste país ainda\./)).toBeVisible();

  // A document added while a country is open starts under it.
  expect((await add(certificate)).country).toBe('PT');
  const documents = page.getByRole('list', { name: 'Documentos' });
  const row = (name: string) => documents.getByRole('listitem').filter({ hasText: name });
  await expect(row(certificate)).toBeVisible();
  await expect(row(passport)).toHaveCount(0);

  await page.getByRole('button', { name: 'Trazer do cofre' }).click();
  await page.getByLabel(passport).check();
  await page.getByRole('button', { name: 'Trazer 1 documento' }).click();
  await expect(page.getByText('Documentos trazidos do cofre para este país.')).toBeVisible();
  await expect(row(passport)).toBeVisible();
  await expectAccessible(page);

  const countries = page.getByRole('navigation', { name: 'Países' });
  // A country's button reads its name, then how many documents it holds.
  const shelf = (name: string, count: number) =>
    countries.getByRole('button', {
      name: new RegExp(`^${name}\\s*:\\s*${String(count)}\\s+documentos?$`),
    });
  await shelf('Todos', 2).click();
  await expect(shelf('Portugal', 2)).toBeVisible();
  await row(passport).getByRole('button', { name: 'Usar em outro país' }).click();
  const another = page.getByRole('dialog', { name: `Usar “${passport}” em qual país?` });
  await another.getByRole('searchbox').fill('Estados Unidos');
  await another.getByRole('button', { name: 'Estados Unidos', exact: true }).click();
  await expect(page.getByText('País adicionado ao documento.')).toBeVisible();
  await expect(shelf('Estados Unidos', 1)).toBeVisible();

  await row(passport).getByRole('button', { name: 'Tirar Portugal deste documento' }).click();
  await expect(
    page.getByText('País tirado do documento. O arquivo continua no cofre.'),
  ).toBeVisible();
  await expect(shelf('Portugal', 1)).toBeVisible();
  await shelf('Estados Unidos', 1).click();
  await expect(row(passport)).toBeVisible();
  await expect(row(certificate)).toHaveCount(0);
  await expectAccessible(page);
  expect(problems).toEqual([]);
});

test('shares a document with a linked account and takes the access back', async ({
  page,
  browser,
}) => {
  const problems = watchProblems(page);
  const owner = await createdPrfCredential(page);
  const { email: ownerEmail } = await seedAccount(owner.credential, owner.userId, {
    confirmed: true,
  });
  const relativeContext = await browser.newContext();
  const relativePage = await relativeContext.newPage();
  await withoutAutofill(relativePage);
  const relative = await createdPrfCredential(relativePage);
  const { email: relativeEmail } = await seedAccount(relative.credential, relative.userId, {
    confirmed: true,
  });
  await linkAccounts(owner.userId, relative.userId);

  await signIn(relativePage, relativeEmail);
  await openVaultPage(relativePage);
  await setUp(relativePage);

  await signIn(page, ownerEmail);
  await openVaultPage(page);
  await setUp(page);
  const fileName = 'passaporte-exemplo.txt';
  const contents = 'synthetic passport scan';
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Adicionar documento' }).click();
  await (
    await chooser
  ).setFiles({ name: fileName, mimeType: 'text/plain', buffer: Buffer.from(contents) });
  await expect(page.getByText('Documento guardado no cofre.')).toBeVisible();

  const documents = page.getByRole('list', { name: 'Documentos' });
  await documents.getByRole('button', { name: 'Compartilhar' }).click();
  const choice = page.getByRole('group', { name: 'Com quem compartilhar' });
  await expect(choice.getByText(/^Primeiro compartilhamento com esta pessoa\./)).toBeVisible();
  await expect(
    choice.getByText(/^Impressão digital da chave: ([0-9a-f]{4} ){7}[0-9a-f]{4}$/),
  ).toBeVisible();
  await expectAccessible(page);
  await choice.getByLabel(relativeEmail).check();
  await expect(choice.getByText(/^Ao salvar, você e mais 1 pessoa/)).toBeVisible();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();
  await expect(documents.getByText('Compartilhado com 1 pessoa')).toBeVisible();
  // The pinned key is trusted now, so the first-share note is gone.
  await expect(choice.getByText(/^Primeiro compartilhamento/)).toHaveCount(0);

  await relativePage.reload();
  await relativePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  const shared = relativePage.getByRole('list', { name: 'Documentos' });
  await expect(shared.getByText(fileName)).toBeVisible();
  await expect(shared.getByText('Compartilhado com você')).toBeVisible();
  const download = relativePage.waitForEvent('download');
  await shared.getByRole('button', { name: 'Baixar' }).click();
  expect(await readFile(await (await download).path(), 'utf8')).toBe(contents);

  await choice.getByLabel(relativeEmail).uncheck();
  await expect(choice.getByText(/^Ao salvar, só você/)).toBeVisible();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();
  await expect(documents.getByText('Compartilhado com 1 pessoa')).toHaveCount(0);

  await relativePage.reload();
  await relativePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(
    relativePage.getByRole('heading', { name: 'O cofre está vazio', exact: true }),
  ).toBeVisible();
  await relativeContext.close();
  expect(problems).toEqual([]);
});

async function downloaded(page: Page, row: ReturnType<Page['getByRole']>) {
  const download = page.waitForEvent('download');
  await row.getByRole('button', { name: 'Baixar' }).click();
  return readFile(await (await download).path(), 'utf8');
}

test('never encrypts to a recipient the server added, and asks before using a restored older list', async ({
  page,
  browser,
}) => {
  const problems = watchProblems(page);
  const owner = await createdPrfCredential(page);
  const { email: ownerEmail } = await seedAccount(owner.credential, owner.userId, {
    confirmed: true,
  });
  const relativeContext = await browser.newContext();
  const relativePage = await relativeContext.newPage();
  await withoutAutofill(relativePage);
  const relative = await createdPrfCredential(relativePage);
  const { email: relativeEmail } = await seedAccount(relative.credential, relative.userId, {
    confirmed: true,
  });
  await linkAccounts(owner.userId, relative.userId);
  await signIn(relativePage, relativeEmail);
  await openVaultPage(relativePage);
  await setUp(relativePage);

  await signIn(page, ownerEmail);
  await openVaultPage(page);
  await setUp(page);
  const fileName = 'visto-exemplo.txt';
  await addFile(page, fileName, 'synthetic visa');
  const documents = page.getByRole('list', { name: 'Documentos' });
  const choice = page.getByRole('group', { name: 'Com quem compartilhar' });
  await documents.getByRole('button', { name: 'Compartilhar' }).click();
  await choice.getByLabel(relativeEmail).check();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();
  const sharedState = await sharingStateOf(owner.userId);
  await choice.getByLabel(relativeEmail).uncheck();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();
  await expect(documents.getByText('Compartilhado com 1 pessoa')).toHaveCount(0);
  await expect
    .poll(async () => (await sharingStateOf(owner.userId)).version)
    .toBeGreaterThan(sharedState.version);

  // A recipient row the owner's list does not name is called out, and its box starts clear.
  const documentId = await addRecipientRow(owner.userId, relative.userId);
  await page.reload();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await documents.getByRole('button', { name: 'Compartilhar' }).click();
  await expect(choice.getByText(/^O servidor diz que 1 pessoa tem acesso/)).toBeVisible();
  await expect(choice.getByLabel(relativeEmail)).not.toBeChecked();
  await expectAccessible(page);
  // The relative is listed by the server, but nothing was encrypted to them.
  await relativePage.reload();
  await relativePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(
    relativePage.getByText(/^Alguns documentos não abriram com a chave atual do cofre\./),
  ).toBeVisible();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();
  await relativePage.reload();
  await relativePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(
    relativePage.getByRole('heading', { name: 'O cofre está vazio', exact: true }),
  ).toBeVisible();

  // A restored older list waits for the owner, who sees what it shares first.
  const highest = (await sharingStateOf(owner.userId)).version;
  await restoreSharingState(owner.userId, sharedState);
  await page.reload();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await documents.getByRole('button', { name: 'Compartilhar' }).click();
  await expect(
    page.getByText(/^A lista de compartilhamento guardada no servidor é mais antiga/),
  ).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Compartilhamentos nesta lista' })
      .getByText(`${fileName}: ${relativeEmail}`),
  ).toBeVisible();
  await expect(choice).toHaveCount(0);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Conferi, pode usar esta lista' }).click();
  await expect(page.getByText('Lista de compartilhamento confirmada.')).toBeVisible();
  // Confirming tags it above the version stored and the one this device saw.
  expect((await sharingStateOf(owner.userId)).version).toBeGreaterThan(highest);

  // No document opens in a new session until its own vault_unlock step-up (spec 0005, R2).
  await signOutAndIn(page, ownerEmail);
  const refused = await page.request.post(`${databaseServer.origin}/v1/vault/documents/download`, {
    headers: { origin: databaseServer.origin },
    data: { documentId },
  });
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toEqual({ error: { code: 'step_up_required' } });
  await relativeContext.close();
  expect(problems).toEqual([]);
});

test('rotates the vault key: a new kit, the old key still opens shared documents, and each owner moves to the new one', async ({
  page,
  browser,
}) => {
  // Three devices, two rotations of their documents and several step-ups.
  test.setTimeout(90_000);
  const problems = watchProblems(page);
  const owner = await createdPrfCredential(page);
  const { email: ownerEmail } = await seedAccount(owner.credential, owner.userId, {
    confirmed: true,
  });
  const relativeContext = await browser.newContext();
  const relativePage = await relativeContext.newPage();
  await withoutAutofill(relativePage);
  const relative = await createdPrfCredential(relativePage);
  const { email: relativeEmail } = await seedAccount(relative.credential, relative.userId, {
    confirmed: true,
  });
  await linkAccounts(owner.userId, relative.userId);

  await signIn(relativePage, relativeEmail);
  await openVaultPage(relativePage);
  await setUp(relativePage);
  await addFile(relativePage, 'rg-exemplo.txt', 'synthetic identity card');

  // A WebAuthn prompt waits for its page to have focus, so each switch brings it to the front.
  await page.bringToFront();
  await signIn(page, ownerEmail);
  await openVaultPage(page);
  await setUp(page);
  await addFile(page, 'passaporte-exemplo.txt', 'synthetic passport scan');
  const documents = page.getByRole('list', { name: 'Documentos' });
  await documents.getByRole('button', { name: 'Compartilhar' }).click();
  const choice = page.getByRole('group', { name: 'Com quem compartilhar' });
  await choice.getByLabel(relativeEmail).check();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();

  // The relative rotates: a new kit straight away, and the replaced key stays open here.
  await relativePage.bringToFront();
  await relativePage.reload();
  await relativePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  await relativePage.getByRole('button', { name: 'Trocar a chave do cofre' }).click();
  const secret = await keepSecret(relativePage);
  const relativeDocuments = relativePage.getByRole('list', { name: 'Documentos' });
  const sharedRow = relativeDocuments.getByRole('listitem').filter({ hasText: 'passaporte' });
  expect(await downloaded(relativePage, sharedRow)).toBe('synthetic passport scan');
  await expect(
    relativePage.getByText('1 documento seu ainda usa a chave antiga do cofre.'),
  ).toBeVisible();
  await expectAccessible(relativePage);

  // The relative moves their own document to the new key.
  await relativePage.getByRole('button', { name: 'Passar para a chave nova' }).click();
  await expect(
    relativePage.getByText('Pronto, seus documentos já usam a chave nova.'),
  ).toBeVisible();

  // Another device without PRF: the new kit opens the vault and, once more, the replaced key,
  // for the document its owner has not moved yet. (One credential on two authenticators: this
  // one's counter starts higher, so the first device signs nothing after it.)
  const deviceContext = await browser.newContext();
  const devicePage = await deviceContext.newPage();
  await devicePage.bringToFront();
  await withoutAutofill(devicePage);
  await virtualAuthenticator(devicePage, relative.credential, {
    userId: relative.userId,
    signCount: 1000,
  });
  await signIn(devicePage, relativeEmail);
  await openVaultPage(devicePage);
  await devicePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  await devicePage.getByLabel('Segredo de recuperação do cofre').fill(secret);
  await devicePage.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(opened(devicePage)).toBeVisible(scrypt);
  await devicePage.getByRole('button', { name: 'Abrir com a chave antiga' }).click();
  await devicePage.getByLabel('Segredo de recuperação do cofre').fill(secret);
  await devicePage.getByRole('button', { name: 'Abrir a chave antiga' }).click();
  await expect(devicePage.getByText('A chave antiga está aberta neste dispositivo.')).toBeVisible(
    scrypt,
  );
  const deviceDocuments = devicePage.getByRole('list', { name: 'Documentos' });
  expect(
    await downloaded(
      devicePage,
      deviceDocuments.getByRole('listitem').filter({ hasText: 'passaporte' }),
    ),
  ).toBe('synthetic passport scan');

  // The owner accepts the new key and saves the share again.
  await page.bringToFront();
  await page.reload();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await documents.getByRole('button', { name: 'Compartilhar' }).click();
  await expect(choice.getByText(/^A chave do cofre desta pessoa mudou\./)).toBeVisible();
  await expect(choice.getByText(/^Impressão digital da chave nova: /)).toBeVisible();
  await choice.getByRole('button', { name: 'Aceitar a chave nova' }).click();
  await choice.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Compartilhamento salvo.')).toBeVisible();

  // Now the new key alone opens both, on the device that keeps it wrapped.
  await devicePage.bringToFront();
  await devicePage.reload();
  await devicePage.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(opened(devicePage)).toBeVisible();
  await expect(deviceDocuments.getByText('rg-exemplo.txt')).toBeVisible();
  await expect(deviceDocuments.getByText('passaporte-exemplo.txt')).toBeVisible();
  await expect(devicePage.getByRole('button', { name: 'Abrir com a chave antiga' })).toHaveCount(0);
  await deviceContext.close();
  await relativeContext.close();
  expect(problems).toEqual([]);
});

test('finishes a rotation the server stored when its answer never arrived', async ({ page }) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);

  // The rotation reaches the server and is stored; the answer is lost on the way back.
  let lost = false;
  await page.route('**/v1/vault/rotate', async (route) => {
    await route.fetch();
    lost = true;
    await route.abort('connectionreset');
  });
  await page.getByRole('button', { name: 'Trocar a chave do cofre' }).click();
  const secret = await keepSecret(page);
  expect(lost).toBe(true);

  await page.getByRole('button', { name: 'Fechar o cofre' }).click();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(opened(page)).toBeVisible();
  expect(secret).not.toBe('');
  expect(withoutCutConnections(problems)).toEqual([]);
});

test('shows a secret the server stored when the answer to a set-up or a re-seal never arrived', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await keepAccountCode(page, 'Mostrar meu código');
  await openVaultPage(page);

  // Each change reaches the server and is stored; the answer is lost on the way back.
  const lost: string[] = [];
  await page.route('**/v1/vault{,/recovery-envelopes}', async (route) => {
    const method = route.request().method();
    if (method === 'GET') return route.fallback();
    await route.fetch();
    lost.push(method);
    return route.abort('connectionreset');
  });
  await setUp(page);
  expect(lost).toEqual(['POST']);

  await keepAccountCode(page, 'Gerar um novo código');
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  // The unlock window has closed by the time the re-seal is checked, and its prompt is dismissed.
  await page.route('**/v1/vault/envelopes', (route) =>
    lost.includes('PUT')
      ? route.fulfill({ status: 403, json: { error: { code: 'step_up_required' } } })
      : route.fallback(),
  );
  await page.exposeFunction('resealed', () => lost.includes('PUT'));
  await page.evaluate(() => {
    const get = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async (options) => {
      const { resealed } = window as unknown as { resealed: () => Promise<boolean> };
      if (!(await resealed())) return get(options);
      navigator.credentials.get = get;
      throw new DOMException('dismissed', 'NotAllowedError');
    };
  });
  await page.getByRole('button', { name: 'Criar o novo segredo' }).click();
  const askAgain = page.getByRole('button', { name: 'Conferir com a chave de acesso' });
  await expect(askAgain).toBeVisible(scrypt);
  await expectAccessible(page);
  await page.unroute('**/v1/vault/envelopes');
  await askAgain.click();
  const secret = await keepSecret(page);
  expect(lost).toEqual(['POST', 'PUT']);

  await signOutAndIn(page, email);
  await openVaultPage(page);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await page.getByLabel('Segredo de recuperação do cofre').fill(secret);
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(opened(page)).toBeVisible(scrypt);
  expect(
    withoutCutConnections(problems).filter((problem) => !problem.includes('status of 403')),
  ).toEqual([]);
});

test('waits out a lost connection after a re-sent set-up was refused, on a device whose storage hangs', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  const create = page.getByRole('button', { name: 'Criar meu cofre' });
  await expect(create).toBeVisible();
  await page.evaluate(() => {
    IDBFactory.prototype.open = () => new EventTarget() as IDBOpenDBRequest;
  });

  // The browser re-sends a request whose connection died, so the refusal is for a stored vault.
  let connected = true;
  await page.route(
    (url) => url.pathname === '/v1/vault',
    async (route) => {
      if (route.request().method() === 'GET') {
        return connected ? route.fallback() : route.abort('connectionreset');
      }
      await route.fetch();
      const refused = await route.fetch();
      expect(refused.status()).toBe(409);
      connected = false;
      return route.fulfill({ response: refused });
    },
  );
  await create.click();
  await expect(page.getByText(/^Ainda não sabemos se o cofre foi salvo\./)).toBeVisible(scrypt);
  await expectAccessible(page);
  connected = true;
  await keepSecret(page);
  // The refusal, and the hung storage reported to a tunnel this server does not have.
  expect(
    withoutCutConnections(problems).filter((problem) => !/status of (409|404)/.test(problem)),
  ).toEqual([]);
});

test('without PRF, the recovery secret opens the vault and the device keeps it wrapped', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);

  const { secret, upload } = await setUp(page);
  expect((upload.postDataJSON() as { passkeyEnvelopes: unknown[] }).passkeyEnvelopes).toEqual([]);

  // The wrapped identity opens the vault again on this device, after the step-up.
  await page.reload();
  const stepUp = page.waitForRequest((request) =>
    request.url().endsWith('/v1/auth/step-up/verify'),
  );
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await stepUp;
  await expect(opened(page)).toBeVisible();

  // Signing out deletes it, so the next unlock needs the secret: the recovery envelope opens.
  await signOutAndIn(page, email);
  await openVaultPage(page);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  const field = page.getByLabel('Segredo de recuperação do cofre');
  await expectAccessible(page);
  await field.fill('0000 0000 0000 0000 0000 0000 00');
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Esse segredo não abre o cofre. Confira e tente de novo.',
  );
  await field.fill(secret.toLowerCase());
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(opened(page)).toBeVisible();
  expect(problems).toEqual([]);
});

test('a new recovery kit gives the vault a new secret at its next opening, and the old one stops', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await keepAccountCode(page, 'Mostrar meu código');
  await expect(page).toHaveURL(`${databaseServer.origin}/`);
  await openVaultPage(page);
  const { secret: old } = await setUp(page);

  // The new account code comes first; the vault's part follows when the vault opens (spec 0003, R6).
  await keepAccountCode(page, 'Gerar um novo código');
  await expect(page).toHaveURL(`${databaseServer.origin}/vault`);
  await expect(page.getByText(/^Seu kit de recuperação mudou/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  const options = page.waitForRequest(
    (request) =>
      request.url().endsWith('/v1/auth/step-up/options') &&
      request.postData()?.includes('sensitive_settings') === true,
  );
  await page.getByRole('button', { name: 'Criar o novo segredo' }).click();
  expect((await options).postDataJSON()).toMatchObject({
    purpose: 'sensitive_settings',
    target: { action: 'resealVaultRecovery' },
  });
  const secret = await keepSecret(page);
  expect(secret).not.toBe(old);

  await signOutAndIn(page, email);
  await openVaultPage(page);
  await expect(page.getByText(/^Seu kit de recuperação mudou/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  const field = page.getByLabel('Segredo de recuperação do cofre');
  await field.fill(old);
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Esse segredo não abre o cofre. Confira e tente de novo.',
  );
  await field.fill(secret);
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(opened(page)).toBeVisible();
  expect(problems).toEqual([]);
});

const rotationDue = (page: Page) => page.getByText(/^Uma chave de acesso foi removida/);

/** Rotates from the open vault and keeps the new kit, which leaves nothing due. */
async function rotate(page: Page) {
  const options = page.waitForRequest(
    (request) =>
      request.url().endsWith('/v1/auth/step-up/options') &&
      request.postData()?.includes('rotateVaultIdentity') === true,
  );
  await page.getByRole('button', { name: 'Trocar a chave do cofre' }).click();
  await options;
  return keepSecret(page);
}

test('offers a rotation once a passkey that could open the vault is removed', async ({ page }) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await seedPasskey(userId, newCredential());
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);
  await expect(rotationDue(page)).toHaveCount(0);

  await page.goto(`${databaseServer.origin}/devices`);
  await page
    .getByRole('listitem')
    .filter({ hasNot: page.getByText('Você entrou neste dispositivo com esta chave.') })
    .getByRole('button', { name: 'Remover esta chave' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(/^Chave removida\./);
  await expect(
    page.getByText(/^A chave de acesso que você removeu pode ter aberto o seu cofre\./),
  ).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Trocar a chave do cofre' }).click();

  // The identity this device keeps wrapped opens the vault; the rotation comes before the documents.
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(rotationDue(page)).toBeVisible();
  await expectAccessible(page);
  await rotate(page);
  await expect(rotationDue(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('after an account recovery, offers a rotation in place of a new secret alone', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  const { secret: old } = await setUp(page);
  await recordEvent(userId, 'recovery_completed');

  await page.reload();
  await expect(page.getByText(/^Seu kit de recuperação mudou/)).toBeVisible();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(page.getByText(/^Como a conta foi recuperada/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Só criar o novo segredo' })).toBeVisible();
  await expectAccessible(page);
  const secret = await rotate(page);
  expect(secret).not.toBe(old);
  await expect(rotationDue(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Criar o novo segredo' })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('after a rotation and a reload, opens the old key so a new kit can re-seal it', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await keepAccountCode(page, 'Mostrar meu código');
  await openVaultPage(page);
  await setUp(page);
  const rotated = await rotate(page);

  // A new kit after a full page load: the replaced identity is no longer held in memory.
  await keepAccountCode(page, 'Gerar um novo código');
  await expect(page).toHaveURL(`${databaseServer.origin}/vault`);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await page.getByRole('button', { name: 'Criar o novo segredo' }).click();
  await expect(page.getByText(/^Antes, abra neste dispositivo a chave antiga/)).toBeVisible();
  await page.getByRole('button', { name: 'Abrir com a chave antiga' }).click();
  await page.getByLabel('Segredo de recuperação do cofre').fill(rotated);
  await page.getByRole('button', { name: 'Abrir a chave antiga' }).click();
  await expect(page.getByText('A chave antiga está aberta neste dispositivo.')).toBeVisible(scrypt);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Criar o novo segredo' }).click();
  expect(await keepSecret(page)).not.toBe(rotated);
  expect(problems).toEqual([]);
});

test('without PRF, a page lost during a rotation loses neither key nor document', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential, undefined, { confirmed: true });
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  const { secret: old } = await setUp(page);
  await addFile(page, 'certidao-exemplo.txt', 'synthetic birth certificate');
  const document = page.getByRole('list', { name: 'Documentos' }).getByRole('listitem');
  const loseThePage = async () => {
    page.once('dialog', (dialog) => void dialog.accept());
    await page.reload();
    await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  };

  // The server stores the rotation, and the page is gone before it hears so.
  const stored = Promise.withResolvers<undefined>();
  await page.route('**/v1/vault/rotate', async (route) => {
    await route.fetch();
    stored.resolve(undefined);
  });
  await page.getByRole('button', { name: 'Trocar a chave do cofre' }).click();
  await stored.promise;
  await page.unroute('**/v1/vault/rotate');
  await loseThePage();
  await page.getByRole('button', { name: 'Deixar para depois' }).click();
  expect(await downloaded(page, document)).toBe('synthetic birth certificate');

  // Then again, with the new secret on screen and nobody having kept it.
  await page.getByRole('button', { name: 'Trocar a chave do cofre' }).click();
  await expect(page.getByRole('group', { name: 'Segredo de recuperação do cofre' })).toBeVisible(
    scrypt,
  );
  await loseThePage();
  await page.getByRole('button', { name: 'Criar o novo segredo' }).click();
  const secret = await keepSecret(page);
  expect(secret).not.toBe(old);
  await page.getByRole('button', { name: 'Passar para a chave nova' }).click();
  await expect(page.getByText('Pronto, seus documentos já usam a chave nova.')).toBeVisible();

  await signOutAndIn(page, email);
  await openVaultPage(page);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await page.getByLabel('Segredo de recuperação do cofre').fill(secret);
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(opened(page)).toBeVisible(scrypt);
  expect(await downloaded(page, document)).toBe('synthetic birth certificate');
  expect(withoutCutConnections(problems)).toEqual([]);
});

test('a new kit can wait once it needs an old key that only the lost kit opens', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential, undefined, { confirmed: true });
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);
  await rotate(page);
  await addFile(page, 'certidao-exemplo.txt', 'synthetic birth certificate');

  await recordEvent(userId, 'recovery_kit_regenerated');
  await page.reload();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  const later = page.getByRole('button', { name: 'Deixar para depois' });
  await expect(page.getByRole('button', { name: 'Criar o novo segredo' })).toBeVisible();
  await expect(later).toHaveCount(0);
  await page.getByRole('button', { name: 'Criar o novo segredo' }).click();
  await expect(page.getByText(/^Antes, abra neste dispositivo a chave antiga/)).toBeVisible();
  await expectAccessible(page);
  await later.click();
  await expect(opened(page)).toBeVisible();
  await expect(page.getByText('certidao-exemplo.txt')).toBeVisible();
  expect(problems).toEqual([]);
});

test('offers another secret when the page went away before the last one was kept', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  await page.getByRole('button', { name: 'Criar meu cofre' }).click();
  const secret = page.getByRole('group', { name: 'Segredo de recuperação do cofre' });
  await expect(secret).toBeVisible(scrypt);

  // As a killed tab would, the page goes without anybody confirming.
  page.once('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(
    page.getByText(/^Você não confirmou que guardou o segredo de recuperação do cofre\./),
  ).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(
    page.getByText(/^Você não confirmou que guardou o último segredo de recuperação do cofre\./),
  ).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Deixar para depois' }).click();
  await expect(opened(page)).toBeVisible();

  // Every opening offers it again, until a secret is kept.
  await page.getByRole('button', { name: 'Fechar o cofre' }).click();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(page.getByRole('button', { name: 'Deixar para depois' })).toBeVisible();

  // After a recovery the old secret must go, so that one cannot wait.
  await recordEvent(userId, 'recovery_completed');
  await page.reload();
  await expect(page.getByText(/^Seu kit de recuperação mudou/)).toBeVisible();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(page.getByText(/^Como a conta foi recuperada/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Deixar para depois' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Só criar o novo segredo' }).click();
  await keepSecret(page);
  await page.reload();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(opened(page)).toBeVisible();
  expect(problems).toEqual([]);
});

test('says when the secret just kept was replaced on another device', async ({ page }) => {
  const { credential, userId } = await createdPrfCredential(page);
  const { email } = await seedAccount(credential, userId);
  await signIn(page, email);
  await openVaultPage(page);
  await page.route('**/v1/vault/recovery-envelopes/confirm', (route) =>
    route.fulfill({ status: 409, json: { error: { code: 'vault_changed' } } }),
  );
  await page.getByRole('button', { name: 'Criar meu cofre' }).click();
  await expect(page.getByRole('group', { name: 'Segredo de recuperação do cofre' })).toBeVisible(
    scrypt,
  );
  await page.getByLabel('Guardei o segredo num lugar seguro').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText(/^O cofre mudou em outro dispositivo enquanto/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Voltar ao cofre' }).click();
  await expect(page.getByRole('button', { name: 'Criar o novo segredo' })).toBeVisible();
});

test('starts over with an empty vault nobody can open, never with documents in it', async ({
  page,
}) => {
  const problems = watchProblems(page);
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential, undefined, { confirmed: true });
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  const { secret } = await setUp(page);
  await addFile(page, 'certidao-exemplo.txt', 'synthetic birth certificate');

  const versionKey = `arca.sharing-version.${userId}`;
  const rememberedVersion = () => page.evaluate((key) => localStorage.getItem(key), versionKey);
  const resetVault = async () => {
    await signOutAndIn(page, email);
    await openVaultPage(page);
    await page.getByRole('button', { name: 'Abrir o cofre' }).click();
    await page.getByRole('button', { name: 'Não tenho o segredo' }).click();
    await expect(page.getByText(/^Se o seu cofre está vazio/)).toBeVisible();
    await page.evaluate((key) => {
      localStorage.setItem(key, '4');
    }, versionKey);
    await page.getByRole('button', { name: 'Apagar o cofre vazio' }).click();
  };
  await resetVault();
  await expect(page.getByText(/^Não dá para recomeçar o cofre/)).toBeVisible();
  expect(await rememberedVersion()).toBe('4');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Voltar', exact: true }).click();
  await page.getByLabel('Segredo de recuperação do cofre').fill(secret);
  await page.getByRole('button', { name: 'Abrir com o segredo' }).click();
  await expect(opened(page)).toBeVisible(scrypt);
  await page
    .getByRole('list', { name: 'Documentos' })
    .getByRole('button', { name: 'Apagar' })
    .click();
  await expect(page.getByText('Documento apagado.')).toBeVisible();

  await resetVault();
  await expect(page.getByRole('button', { name: 'Criar meu cofre' })).toBeVisible();
  expect(await rememberedVersion()).toBeNull();
  expect((await setUp(page)).secret).not.toBe(secret);
  expect(problems.filter((problem) => !problem.includes('status of 409'))).toEqual([]);
});

test('keeps nothing of a vault whose set-up is answered after the sign-out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);

  const answer = Promise.withResolvers<undefined>();
  let stored = false;
  await page.route(
    (url) => url.pathname === '/v1/vault',
    async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const response = await route.fetch();
      stored = true;
      await answer.promise;
      return route.fulfill({ response });
    },
  );
  await page.getByRole('button', { name: 'Criar meu cofre' }).click();
  await expect.poll(() => stored, scrypt).toBe(true);
  const menu = page.getByRole('navigation', { name: 'Navegação principal' });
  await menu.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByRole('button', { name: 'Sair assim mesmo' }).click();
  const signInLink = page.getByRole('main').getByRole('link', { name: 'Entrar', exact: true });
  await expect(signInLink).toBeVisible();
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/v1/vault'),
  );
  answer.resolve(undefined);
  await answered;
  // Time for a store the step would start now.
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name)),
  ).not.toContain('arca-key-storage');

  await signInLink.click();
  await page.getByRole('button', { name: 'Entrar com chave de acesso' }).click();
  await expect(page.getByText(`Você entrou como ${email}.`)).toBeVisible();
  await menu.getByRole('link', { name: 'Cofre', exact: true }).click();
  await page.getByRole('button', { name: 'Abrir o cofre' }).click();
  await expect(page.getByLabel('Segredo de recuperação do cofre')).toBeVisible();
});

test('closes after 15 minutes without activity, and activity keeps it open', async ({ page }) => {
  const problems = watchProblems(page);
  await page.clock.install();
  const credential = newCredential();
  const { userId, email } = await seedAccount(credential);
  await virtualAuthenticator(page, credential, { userId });
  await signIn(page, email);
  await openVaultPage(page);
  await setUp(page);

  await page.clock.fastForward('10:00');
  await page.getByRole('heading', { level: 2, name: 'Cofre' }).click();
  await page.clock.fastForward('10:00');
  await expect(opened(page)).toBeVisible();

  await page.clock.fastForward('15:01');
  await expect(page.getByRole('button', { name: 'Abrir o cofre' })).toBeVisible();
  expect(problems).toEqual([]);
});
