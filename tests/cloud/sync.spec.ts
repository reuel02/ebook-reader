import AxeBuilder from '@axe-core/playwright'
import {
  addBooks,
  expectPage,
  expectRendered,
  expectSavedPage,
  goToPage,
  hideControls,
  marks,
  openBook,
  selectionBar,
  selectRuns,
  tapFirstMark,
} from '../e2e/helpers'
import { expect, test, type Page } from '../e2e/test'
import { admin, newUser, PASSWORD, pull, type TestUser } from './server'

const cloudButton = (page: Page, state?: string) =>
  page.getByRole('button', { name: state ? `Nuvem: ${state}` : /^Nuvem:/ })
const sheet = (page: Page) => page.getByRole('dialog')
const books = (page: Page) => page.getByRole('list', { name: 'Livros' })
const library = (page: Page) => page.getByRole('button', { name: 'Voltar à biblioteca' })

const SERVER = `${process.env.VITE_SUPABASE_URL}/**`
const isWebKit = (page: Page) => page.context().browser()?.browserType().name() !== 'chromium'

/**
 * Sem internet. O WebKit do Playwright não abre o app offline; nele, só a nuvem
 * fica fora de alcance.
 */
const disconnect = (page: Page) =>
  isWebKit(page)
    ? page.context().route(SERVER, (route) => route.abort())
    : page.context().setOffline(true)
const reconnect = (page: Page) =>
  isWebKit(page) ? page.context().unroute(SERVER) : page.context().setOffline(false)

async function fillSignIn(page: Page, email: string, password = PASSWORD) {
  await cloudButton(page).click()
  await sheet(page).getByLabel('E-mail').fill(email)
  await sheet(page).getByLabel('Senha').fill(password)
  await sheet(page).getByRole('button', { name: 'Entrar' }).click()
}

async function signIn(page: Page, user: TestUser) {
  await fillSignIn(page, user.email)
  await expect(sheet(page).getByText(user.email)).toBeVisible()
  await expect(sheet(page).getByRole('status')).toContainText('Em dia')
  await sheet(page).getByRole('button', { name: 'Fechar' }).click()
}

/** Sincroniza agora, em vez de esperar o próximo minuto. */
async function sync(page: Page) {
  await cloudButton(page).click()
  await sheet(page).getByRole('button', { name: 'Sincronizar agora' }).click()
  await expect(sheet(page).getByRole('status')).toContainText('Em dia')
  await sheet(page).getByRole('button', { name: 'Fechar' }).click()
}

const storedFiles = async (user: TestUser) =>
  ((await user.client.storage.from('books').list(user.id)).data ?? []).map((f) => f.name).sort()

async function backToLibrary(page: Page) {
  if (!(await library(page).isVisible()) || (await page.locator('header[inert]').count()) > 0) {
    await hideControls(page)
  }
  await library(page).click()
  await expect(books(page)).toBeVisible()
}

async function highlight(page: Page, note?: string) {
  await selectRuns(page, 1, 0)
  await selectionBar(page).getByRole('button', { name: 'Destacar em verde' }).click()
  await expect(marks(page)).toHaveCount(1)
  if (note) await writeNote(page, note)
}

async function writeNote(page: Page, note: string) {
  await tapFirstMark(page)
  await sheet(page).getByRole('textbox', { name: 'Nota' }).fill(note)
  await sheet(page).getByRole('button', { name: 'Concluir' }).click()
  await expect(sheet(page)).toBeHidden()
}

/** Um aparelho com o romance, já ligado à conta e com o PDF enviado. */
async function firstDevice(page: Page, user: TestUser) {
  await page.goto('/')
  await addBooks(page, 'romance')
  await expect(books(page).getByRole('link')).toHaveCount(1)
  await signIn(page, user)
  await expect.poll(() => storedFiles(user)).toHaveLength(2)
}

async function secondDevice(page: Page, user: TestUser) {
  await page.goto('/')
  await signIn(page, user)
  await expect(books(page).getByRole('link')).toHaveCount(1)
}

test('o que é feito num aparelho aparece no outro', async ({ page, newDevice }) => {
  const user = await newUser()
  await page.goto('/')
  await addBooks(page, 'romance')
  await openBook(page, 'O Romance de Teste')
  await hideControls(page)
  await highlight(page, 'Do primeiro aparelho')
  await goToPage(page, 12)
  await expectRendered(page, 12)
  await expectSavedPage(page, 12)
  await backToLibrary(page)
  // Só agora entra: o que já existia vai junto.
  await signIn(page, user)
  await expect.poll(() => storedFiles(user)).toHaveLength(2)

  const other = await newDevice()
  await secondDevice(other, user)
  await expect(books(other).getByRole('img', { name: 'Não baixado neste aparelho' })).toBeVisible()
  await expect(books(other).locator('img[src^="blob:"]')).toBeVisible()

  await books(other).getByRole('link').click()
  await expectRendered(other, 12)
  await hideControls(other)
  await goToPage(other, 1)
  await expect(marks(other)).toHaveCount(1)
  await tapFirstMark(other)
  await expect(sheet(other).getByRole('textbox', { name: 'Nota' })).toHaveValue('Do primeiro aparelho')
  await sheet(other).getByRole('button', { name: 'Concluir' }).click()

  // Baixado uma vez, abre sem internet.
  await disconnect(other)
  await backToLibrary(other)
  await expect(cloudButton(other, 'sem conexão')).toBeVisible()
  await expect(books(other).getByRole('img', { name: 'Não baixado neste aparelho' })).toBeHidden()
  await openBook(other, 'O Romance de Teste')
})

test('lê e anota sem internet, e as notas divergentes sobrevivem', async ({ page, newDevice }) => {
  const user = await newUser()
  await firstDevice(page, user)
  await openBook(page, 'O Romance de Teste')
  await hideControls(page)
  await highlight(page)
  await backToLibrary(page)
  await sync(page)

  const other = await newDevice()
  await secondDevice(other, user)
  await books(other).getByRole('link').click()
  await expect(marks(other)).toHaveCount(1)

  // Os dois anotam o mesmo destaque desconectados.
  await disconnect(page)
  await disconnect(other)
  await openBook(page, 'O Romance de Teste')
  await hideControls(page)
  await writeNote(page, 'Escrita no metrô')
  await hideControls(other)
  await writeNote(other, 'Escrita em casa')

  await reconnect(page)
  await backToLibrary(page)
  await sync(page)
  await reconnect(other)
  await backToLibrary(other)
  await sync(other)
  await sync(page)

  for (const device of [page, other]) {
    await openBook(device, 'O Romance de Teste')
    await hideControls(device)
    await tapFirstMark(device)
    const note = sheet(device).getByRole('textbox', { name: 'Nota' })
    await expect(note).toHaveValue(/Escrita no metrô/)
    await expect(note).toHaveValue(/Escrita em casa/)
  }
})

test('coleções e tempo de leitura chegam ao outro aparelho', async ({ page, newDevice }) => {
  const user = await newUser()
  await firstDevice(page, user)
  await page.getByRole('button', { name: 'Criar uma coleção' }).click()
  await sheet(page).getByLabel('Nome').fill('Ficção')
  await sheet(page).getByRole('checkbox').check()
  await sheet(page).getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Ficção (1)')).toBeVisible()
  // Menos de 10 segundos não contam como leitura.
  await openBook(page, 'O Romance de Teste')
  await page.waitForTimeout(11_000)
  await backToLibrary(page)
  await expect(page.getByText('menos de 1 min de leitura hoje')).toBeVisible()
  await sync(page)

  const other = await newDevice()
  await other.goto('/')
  await signIn(other, user)
  await expect(other.getByText('Ficção (1)')).toBeVisible()
  await expect(other.getByText('menos de 1 min de leitura hoje')).toBeVisible()

  // A exclusão também chega, e os livros ficam.
  await other.getByText('Ficção (1)').click()
  await other.getByRole('button', { name: 'Editar a coleção Ficção' }).click()
  await other.getByRole('button', { name: 'Excluir coleção' }).click()
  await other.getByRole('button', { name: 'Excluir coleção' }).click()
  await sync(other)
  await sync(page)
  await expect(page.getByRole('button', { name: 'Criar uma coleção' })).toBeVisible()
  await expect(books(page).getByRole('listitem')).toHaveCount(1)
})

test('pergunta se quer ir para a página do outro aparelho', async ({ page, newDevice }) => {
  const user = await newUser()
  await firstDevice(page, user)
  const other = await newDevice()
  await secondDevice(other, user)

  await openBook(page, 'O Romance de Teste')
  await hideControls(page)
  await goToPage(page, 5)
  await expectRendered(page, 5)
  await backToLibrary(page)
  await sync(page)

  await books(other).getByRole('link').click()
  await expectRendered(other, 1)
  await hideControls(other)
  await goToPage(other, 30)
  await expectSavedPage(other, 30)
  await backToLibrary(other)
  await sync(other)

  // Com o livro já aberto: a pergunta chega com a sincronização.
  await books(page).getByRole('link').click()
  await expectRendered(page, 5)
  const go = page.getByRole('button', { name: 'Ir para a página 30' })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(go).toBeVisible()
  await expectPage(page, 5)
  await go.click()
  await expectRendered(page, 30)
  await expect(go).toBeHidden()
  await page.getByRole('button', { name: 'Voltar à página 5' }).click()
  await expectRendered(page, 5)
  await page.waitForTimeout(500)
  await expect(go).toBeHidden()
})

test('exclui em todos os aparelhos, ou tira só deste', async ({ page, newDevice }) => {
  const user = await newUser()
  await firstDevice(page, user)
  const other = await newDevice()
  await secondDevice(other, user)
  await books(other).getByRole('link').click()
  await expectRendered(other, 1)
  await hideControls(other)
  await backToLibrary(other)

  const details = page.getByRole('button', { name: /^Detalhes de/ })
  await details.click()
  await sheet(page).getByRole('button', { name: 'Tirar deste aparelho' }).click()
  await expect(books(page).getByRole('img', { name: 'Não baixado neste aparelho' })).toBeVisible()
  await sync(page)
  expect(await storedFiles(user)).toHaveLength(2)
  await details.click()
  await sheet(page).getByRole('button', { name: 'Baixar e abrir' }).click()
  await expectRendered(page, 1)
  await hideControls(page)
  await backToLibrary(page)

  await details.click()
  await sheet(page).getByRole('button', { name: 'Excluir livro' }).click()
  await expect(sheet(page)).toContainText('da nuvem e de todos os seus aparelhos')
  await sheet(page).getByRole('button', { name: 'Excluir livro' }).click()
  await expect.poll(() => storedFiles(user), { timeout: 15_000 }).toEqual([])
  await sync(other)
  await expect(other.getByText('Sua estante está vazia')).toBeVisible()

  // Trazer o arquivo de volta vale para os dois.
  await addBooks(other, 'romance')
  await expect(books(other).getByRole('link')).toHaveCount(1)
  await expect.poll(() => storedFiles(user), { timeout: 15_000 }).toHaveLength(2)
  await sync(page)
  await expect(books(page).getByRole('link')).toHaveCount(1)
})

test('retoma o envio de um PDF grande de onde parou', async ({ page }) => {
  const user = await newUser()
  await page.goto('/')
  await addBooks(page, 'pesado')
  await expect(books(page).getByRole('link')).toHaveCount(1)

  const created: string[] = []
  const chunks: number[] = []
  page.on('request', (request) => {
    if (!request.url().includes('/upload/resumable')) return
    if (request.method() === 'POST') created.push(request.url())
    if (request.method() === 'PATCH') chunks.push(Number(request.headers()['upload-offset']))
  })
  // A conexão cai depois do primeiro pedaço.
  await page.route('**/upload/resumable/**', (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  )
  await signIn(page, user)
  await expect.poll(() => chunks.length, { timeout: 15_000 }).toBeGreaterThan(0)
  await page.unroute('**/upload/resumable/**')
  await page.reload()

  await expect
    .poll(() => storedFiles(user), { timeout: 30_000 })
    .toContainEqual(expect.stringMatching(/\.pdf$/))
  expect(created).toHaveLength(1)
  expect(Math.min(...chunks)).toBeGreaterThanOrEqual(6 * 1024 * 1024)
})

test('protege a entrada e avisa quando a sessão acaba', async ({ page }) => {
  const user = await newUser()
  await page.goto('/')
  await addBooks(page, 'curto')
  await expect(books(page).getByRole('link')).toHaveCount(1)
  await fillSignIn(page, user.email, 'errada')
  await expect(sheet(page).getByRole('alert')).toHaveText('E-mail ou senha incorretos.')
  await sheet(page).getByRole('button', { name: 'Fechar' }).click()
  await signIn(page, user)

  // A sessão é revogada e o token guardado vence.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!
    const session = JSON.parse(localStorage.getItem(key)!) as object
    const broken = { ...session, expires_at: 1, refresh_token: 'revogado' }
    localStorage.setItem(key, JSON.stringify(broken))
  })
  await page.reload()
  await cloudButton(page, 'entre de novo').click()
  await expect(sheet(page).getByLabel('E-mail')).toHaveValue(user.email)
  await sheet(page).getByLabel('Senha').fill(PASSWORD)
  await sheet(page).getByRole('button', { name: 'Entrar' }).click()
  await expect(sheet(page).getByRole('status')).toContainText('Em dia')

  await sheet(page).getByRole('button', { name: 'Trocar senha' }).click()
  await sheet(page).getByLabel(/Senha nova/).fill('outra-senha-456')
  await sheet(page).getByRole('button', { name: 'Trocar senha' }).click()
  await sheet(page).getByRole('button', { name: 'Sair' }).click()
  await sheet(page).getByRole('button', { name: 'Fechar' }).click()
  await expect(books(page).getByRole('link')).toHaveCount(1)
  await fillSignIn(page, user.email, 'outra-senha-456')
  await expect(sheet(page).getByRole('status')).toContainText('Em dia')
})

test('token vencido sem internet não derruba a conta', async ({ page }) => {
  const user = await newUser()
  await page.goto('/')
  await signIn(page, user)
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'))!
    const session = JSON.parse(localStorage.getItem(key)!) as object
    localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }))
  })
  // Só o Supabase fica fora do ar, para a página poder recarregar.
  await page.route(SERVER, (route) => route.abort())
  await page.reload()
  await expect(cloudButton(page, 'sem conexão')).toBeVisible({ timeout: 40_000 })
  await page.unroute(SERVER)
  await sync(page)
})

test('não mistura duas contas sem perguntar', async ({ page }) => {
  const [ana, bia] = await Promise.all([newUser(), newUser()])
  await firstDevice(page, ana)
  await cloudButton(page).click()
  await sheet(page).getByRole('button', { name: 'Sair' }).click()
  await sheet(page).getByRole('button', { name: 'Fechar' }).click()

  await fillSignIn(page, bia.email)
  await expect(sheet(page)).toContainText('são de outra conta')
  await sheet(page).getByRole('button', { name: 'Cancelar' }).click()
  expect(await pull(bia.client)).toEqual([])
  await sheet(page).getByLabel('Senha').fill(PASSWORD)
  await sheet(page).getByRole('button', { name: 'Entrar' }).click()
  await sheet(page).getByRole('button', { name: 'Juntar' }).click()
  await expect(sheet(page).getByRole('status')).toContainText('Em dia')
  await expect.poll(() => storedFiles(bia)).toHaveLength(2)
  expect(await storedFiles(ana)).toHaveLength(2)
})

test('se a conta for apagada no servidor, nada se perde no aparelho', async ({ page }) => {
  const user = await newUser()
  await firstDevice(page, user)
  await admin().storage.from('books').remove((await storedFiles(user)).map((f) => `${user.id}/${f}`))
  expect((await admin().auth.admin.deleteUser(user.id)).error).toBeNull()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(cloudButton(page)).toBeVisible()
  await openBook(page, 'O Romance de Teste')
})

test('ao sair do app, o ponto da leitura segue na hora', async ({ page }) => {
  const user = await newUser()
  await firstDevice(page, user)
  await openBook(page, 'O Romance de Teste')
  await hideControls(page)
  await goToPage(page, 7)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  // Bem antes da pausa normal entre envios.
  await expect
    .poll(
      async () =>
        (await pull(user.client)).find((r) => r.tbl === 'reading_positions')?.data.page,
      { timeout: 1500, intervals: [100] },
    )
    .toBe(7)
})

for (const theme of ['light', 'sepia', 'dark'] as const) {
  test(`acessibilidade da nuvem, tema ${theme}`, async ({ page }) => {
    const user = await newUser()
    await page.addInitScript(
      (theme) => localStorage.setItem('prefs', JSON.stringify({ theme })),
      theme,
    )
    await page.goto('/')
    const problems = async () =>
      (await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.help}`)
    await fillSignIn(page, user.email, 'errada')
    await expect(sheet(page).getByRole('alert')).not.toBeEmpty()
    expect(await problems()).toEqual([])
    await sheet(page).getByLabel('Senha').fill(PASSWORD)
    await sheet(page).getByRole('button', { name: 'Entrar' }).click()
    await expect(sheet(page).getByRole('status')).toContainText('Em dia')
    expect(await problems()).toEqual([])
  })
}
