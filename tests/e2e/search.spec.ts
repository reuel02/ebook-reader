import { sentence } from './fixtures'
import {
  addBooks,
  expectPage,
  expectRendered,
  expectSavedPage,
  hideControls,
  pageFrame,
  panelButton,
  startReading,
  tapAt,
} from './helpers'
import { expect, test, type Page } from './test'

const field = (page: Page) => page.getByRole('searchbox', { name: 'Buscar neste livro' })
const results = (page: Page) =>
  page.getByRole('list', { name: 'Resultados da busca' }).getByRole('button')
const status = (page: Page) => page.getByRole('search').getByRole('status')
const stepper = (page: Page) => page.getByRole('group', { name: 'Resultados da busca' })

async function searchFor(page: Page, query: string) {
  await hideControls(page)
  await panelButton(page, 'Buscar').click()
  await expect(field(page)).toBeFocused()
  await field(page).fill(query)
}

/** No computador o painel fica aberto ao lado; aqui só interessa a página. */
async function closePanel(page: Page) {
  const close = page.getByRole('button', { name: 'Fechar painel' })
  if (await close.isVisible()) await close.click()
}

test('acha em todo o livro, mostra o contexto e leva até a página', async ({ page }) => {
  await startReading(page)
  // Sem acento e em maiúsculas.
  await searchFor(page, 'ROMANCE, PAGINA 2')
  await expect(status(page)).toHaveText('11 resultados')
  await expect(results(page).first()).toContainText('Romance, página 2')
  await expect(results(page).first()).toContainText('Era uma manhã clara')
  await expect(results(page).nth(3)).toContainText('Página 22, Capítulo 3')

  await results(page).nth(3).click()
  await closePanel(page)
  await expectRendered(page, 22)
  await expect(pageFrame(page, 22).locator('.found')).toHaveCount(1)
  await expect(stepper(page)).toContainText('4 de 11')

  await stepper(page).getByRole('button', { name: 'Próximo resultado' }).click()
  await expectRendered(page, 23)
  await expect(pageFrame(page, 23).locator('.found')).toHaveCount(1)
  await expect(page.locator('.found')).toHaveCount(1)

  // Toques seguidos não se atropelam.
  await stepper(page)
    .getByRole('button', { name: 'Próximo resultado' })
    .evaluate((button: HTMLButtonElement) => {
      button.click()
      requestAnimationFrame(() => button.click())
    })
  await expect(stepper(page)).toContainText('7 de 11')
  await expectRendered(page, 25)

  await stepper(page).getByRole('button', { name: 'Encerrar a busca' }).click()
  await expect(page.locator('.found')).toHaveCount(0)
  await page.getByRole('button', { name: 'Voltar à página 1' }).click()
  await expectRendered(page, 1)
})

test('o resultado continua marcado ao trocar de modo', async ({ page }) => {
  await startReading(page, 'estrada', 'A Estrada')
  await searchFor(page, sentence(120))
  await expect(results(page)).toHaveCount(1)
  await results(page).click()
  await closePanel(page)
  await expect(page.locator('[data-page] .found').first()).toBeInViewport()

  await page.keyboard.press('t')
  const found = page.locator('[data-text-view] .found')
  await expect(found.first()).toBeInViewport()
  const text = (await found.allTextContents()).join(' ')
  expect(text.replace(/\s+/g, '')).toBe(sentence(120).replace(/\s+/g, ''))
})

test('acha palavras hifenizadas e ignora cabeçalhos', async ({ page }) => {
  await startReading(page, 'estrada', 'A Estrada')
  // O livro tem 441 frases, e uma em cada quatro começa assim. Várias se partem no fim da linha.
  await searchFor(page, 'o companheiro de viagem contava')
  await expect(status(page)).toHaveText('110 resultados')
  // Está no alto de metade das páginas, e em nenhuma linha do texto.
  await field(page).fill('Beto Autor')
  await expect(status(page)).toHaveText('Nenhum resultado neste livro.')
})

test('livro de 600 páginas: resultados aos poucos e rápido na segunda vez', async ({ page }) => {
  await startReading(page, 'longo', 'Livro Longo')
  await searchFor(page, 'longo, página 599')
  await expect(status(page)).toHaveText('1 resultado')
  await results(page).click()
  await closePanel(page)
  await expectPage(page, 599)
  await expectSavedPage(page, 599)

  await page.reload()
  await expectPage(page, 599)
  await searchFor(page, 'página 12')
  await expect(status(page)).toHaveText('11 resultados', { timeout: 2000 })
  await field(page).fill('leitura seguia')
  await expect(status(page)).toHaveText(/Os primeiros 500 resultados/)
})

test('avisa que um livro digitalizado não tem texto para procurar', async ({ page }) => {
  await page.goto('/')
  await addBooks(page, 'digitalizado')
  await page.getByRole('list', { name: 'Livros' }).getByRole('link').click()
  await expectRendered(page, 1)
  await page.keyboard.press('/')
  await expect(page.getByText('sem texto para procurar')).toBeVisible()
})

test('busca só com o teclado', async ({ page, isMobile }) => {
  test.skip(isMobile, 'O painel ao lado só existe em telas largas')
  await startReading(page)
  await page.keyboard.press('Control+f')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('Romance, página 3')
  await expect(status(page)).toHaveText('11 resultados')
  await page.keyboard.press('Enter')
  await expectPage(page, 3)
  await page.keyboard.press('Enter')
  await expectPage(page, 30)
  await tapAt(page, 0.6, 0.4)
  await expect(field(page)).not.toBeFocused()
  await page.keyboard.press('Control+f')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(field(page)).toBeHidden()
  await expect(stepper(page)).toContainText('2 de 11')
})
