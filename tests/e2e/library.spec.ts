import { expect, test } from './test'
import { addBooks, expectRendered, openBook } from './helpers'

test.beforeEach(({ page }) => page.goto('/'))

test('adiciona vários PDFs, com capa e dados', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Sua estante está vazia' })).toBeVisible()
  await addBooks(page, 'romance', 'curto')
  const books = page.getByRole('list', { name: 'Livros' })
  await expect(books.getByRole('listitem')).toHaveCount(2)
  await expect(books.getByRole('link', { name: 'O Romance de Teste' }).locator('img')).toHaveJSProperty(
    'complete',
    true,
  )
  // Sem título nos metadados, vale o nome do arquivo.
  await expect(books.getByRole('link', { name: 'curto' })).toBeVisible()
})

test('explica cada problema de importação', async ({ page }) => {
  await addBooks(page, 'romance', 'corrompido', 'senha', 'digitalizado')
  const status = page.getByRole('status', { name: 'Livros sendo adicionados' })
  await expect(status).toContainText('corrompido ou não é um PDF')
  await expect(status).toContainText('protegido por senha')
  await expect(status).toContainText('digitalizado (só imagens)')
  await expect(page.getByRole('list', { name: 'Livros' }).getByRole('listitem')).toHaveCount(2)

  await addBooks(page, 'romance')
  await expect(status).toContainText('Você já tem este livro')
})

test('edita, busca, ordena e exclui', async ({ page }) => {
  await addBooks(page, 'romance', 'curto')
  const books = page.getByRole('list', { name: 'Livros' })
  await page.getByRole('button', { name: 'Detalhes de curto' }).click()
  await page.getByRole('textbox', { name: 'Título' }).fill('Água Viva')
  await page.getByRole('textbox', { name: 'Autor' }).fill('Clarice Lispector')
  await page.getByText('Concluído', { exact: true }).click()
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(books.getByRole('link', { name: 'Água Viva' })).toBeVisible()
  await expect(books).toContainText('Concluído')

  await page.getByLabel('Ordem').selectOption('title')
  await expect(books.getByRole('link').first()).toHaveAccessibleName(/Água Viva/)

  await page.getByRole('searchbox').fill('clarice')
  await expect(books.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('searchbox').fill('')

  await page.getByRole('button', { name: 'Detalhes de Água Viva' }).click()
  await page.getByRole('button', { name: 'Excluir livro' }).click()
  await expect(page.getByRole('heading', { name: 'Excluir este livro?' })).toBeVisible()
  await page.getByRole('button', { name: 'Excluir livro' }).click()
  await expect(books.getByRole('listitem')).toHaveCount(1)
})

test('lê um livro digitalizado', async ({ page }) => {
  await addBooks(page, 'digitalizado')
  await openBook(page, 'Livro Digitalizado')
  await page.getByRole('button', { name: 'Aparência' }).click()
  await expect(page.getByText('Este PDF é digitalizado')).toBeVisible()
})

test('avisa quando o endereço é de um livro que não existe', async ({ page }) => {
  await page.goto('/livro/nao-existe')
  await expect(page.getByRole('heading', { name: 'Livro não encontrado' })).toBeVisible()
  await page.getByRole('link', { name: 'Ir para a biblioteca' }).click()
  await expect(page.getByRole('heading', { name: 'Sua estante está vazia' })).toBeVisible()
})

test('aceita arquivos arrastados', async ({ page, isMobile }) => {
  test.skip(isMobile, 'só no desktop')
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    transfer.items.add(new File(['não é pdf'], 'solto.pdf', { type: 'application/pdf' }))
    return transfer
  })
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: data })
  await expect(page.getByText('Solte os PDFs aqui')).toBeVisible()
  await page.dispatchEvent('body', 'drop', { dataTransfer: data })
  await expect(page.getByText('solto.pdf')).toBeVisible()
  await expect(page.getByText('Solte os PDFs aqui')).toBeHidden()
})

test('funciona sem internet depois da primeira visita', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'o WebKit do Playwright não simula offline com service worker')
  await addBooks(page, 'romance')
  await expect(page.getByRole('list', { name: 'Livros' }).getByRole('listitem')).toHaveCount(1)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await openBook(page, 'O Romance de Teste')
  await page.reload()
  await expectRendered(page, 1)
})

test('na primeira visita, sem reabrir, já abre livros sem internet', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'o WebKit do Playwright não simula offline com service worker')
  await addBooks(page, 'romance')
  await expect(page.getByRole('list', { name: 'Livros' }).getByRole('listitem')).toHaveCount(1)
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await context.setOffline(true)
  await openBook(page, 'O Romance de Teste')
})

test('explica por que a aba privada do Safari não serve', async ({ browser, browserName }) => {
  test.skip(browserName !== 'webkit', 'limite só do Safari')
  const page = await browser.newPage()
  page.on('console', (message) => console.log(`[privada] ${message.text()}`))
  await page.goto('/')
  await addBooks(page, 'curto')
  await expect(page.getByRole('status', { name: 'Livros sendo adicionados' })).toContainText(
    'aba privada',
  )
  await page.close()
})
