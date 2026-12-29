import { readFile } from 'node:fs/promises'
import type { Download } from '@playwright/test'
import { addBooks, expectPage, expectRendered, goToPage, hideControls, openBook, panelButton, startReading, tapAt } from './helpers'
import { expect, test, type Page } from './test'

const pageFrame = (page: Page, n: number) =>
  page.getByRole('group', { name: `Página ${n}`, exact: true })

/** Seleciona do trecho `from` ao trecho `to` da camada de texto. */
async function selectRuns(page: Page, n: number, from: number, to = from, endPage = n) {
  await expect(pageFrame(page, endPage).locator('.textLayer .endOfContent')).toBeAttached()
  await page.evaluate(
    ([n, from, to, endPage]) => {
      const run = (p: number, i: number) =>
        document.querySelectorAll(`[data-page="${p}"] .textLayer > span`)[i]!.firstChild!
      const last = run(endPage, to)
      document
        .getSelection()!
        .setBaseAndExtent(run(n, from), 0, last, last.textContent!.length)
    },
    [n, from, to, endPage] as const,
  )
}

const bar = (page: Page) => page.getByRole('toolbar', { name: 'Texto selecionado' })
const marks = (page: Page, n = 1) => pageFrame(page, n).locator('[data-highlight]')

async function tapFirstMark(page: Page, n = 1) {
  const box = (await marks(page, n).first().boundingBox())!
  const { width, height } = page.viewportSize()!
  await tapAt(page, (box.x + box.width / 2) / width, (box.y + box.height / 2) / height)
}

const openNotes = async (page: Page) => {
  await hideControls(page)
  await panelButton(page, 'Notas').click()
}
const list = (page: Page) => page.getByRole('list', { name: 'Anotações do livro' })
const read = async (download: Download) => readFile(await download.path(), 'utf8')

test('destaca, anota, muda a cor, exclui e desfaz', async ({ page }) => {
  await startReading(page)
  await selectRuns(page, 1, 0)
  await bar(page).getByRole('button', { name: 'Destacar em verde' }).click()
  await expect(bar(page)).toBeHidden()
  await expect(marks(page)).toHaveCount(1)

  // O destaque cobre a linha selecionada.
  const mark = (await marks(page).boundingBox())!
  const run = (await pageFrame(page, 1).locator('.textLayer > span').first().boundingBox())!
  expect(Math.abs(mark.x - run.x)).toBeLessThan(2)
  expect(Math.abs(mark.width - run.width)).toBeLessThan(3)
  expect(Math.abs(mark.y - run.y)).toBeLessThan(5)

  await tapFirstMark(page)
  const sheet = page.getByRole('dialog', { name: 'Destaque, página 1' })
  await expect(sheet).toContainText('Romance, página 1')
  await sheet.getByRole('button', { name: 'Mudar para rosa' }).click()
  await sheet.getByRole('textbox', { name: 'Nota' }).fill('Título do capítulo')
  await sheet.getByRole('button', { name: 'Concluir' }).click()
  await expect(marks(page)).toHaveClass('has-note')

  await page.reload()
  await expectRendered(page, 1)
  await expect(marks(page)).toHaveAttribute('style', /--hl-pink/)
  await tapFirstMark(page)
  await expect(sheet.getByRole('textbox', { name: 'Nota' })).toHaveValue('Título do capítulo')
  await sheet.getByRole('button', { name: 'Excluir' }).click()
  await expect(marks(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect(marks(page)).toHaveCount(1)
  await expectPage(page, 1)
})

test('destaca várias linhas e o destaque acompanha zoom e corte', async ({ page }) => {
  await startReading(page)
  await selectRuns(page, 1, 1, 8)
  await bar(page).getByRole('button', { name: 'Destacar em amarelo' }).click()
  await expect(marks(page).nth(1)).toBeAttached()

  const offset = async () => {
    const mark = (await marks(page).first().boundingBox())!
    const run = (await pageFrame(page, 1).locator('.textLayer > span').nth(1).boundingBox())!
    return Math.hypot(mark.x - run.x, mark.y - run.y)
  }
  expect(await offset()).toBeLessThan(2)
  const before = (await marks(page).first().boundingBox())!.width
  await page.keyboard.press('+')
  await page.keyboard.press('+')
  await expect
    .poll(async () => (await marks(page).first().boundingBox())!.width / before)
    .toBeCloseTo(1.5, 1)
  expect(await offset()).toBeLessThan(3)
})

test('um destaque pode atravessar páginas na rolagem contínua', async ({ page }) => {
  await startReading(page)
  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText('Rolagem', { exact: true }).click()
  await page.keyboard.press('Escape')
  await expectRendered(page, 1)
  await selectRuns(page, 1, 5, 0, 2)
  await bar(page).getByRole('button', { name: 'Destacar em azul' }).click()
  await expect(marks(page, 1).first()).toBeAttached()
  await expect(marks(page, 2)).toHaveCount(1)
})

test('marcador, painel com filtro, salto e exportação', async ({ page }) => {
  await startReading(page)
  await goToPage(page, 12)
  await expectRendered(page, 12)
  const bookmark = page.getByRole('button', { name: 'Marcar esta página' })
  await bookmark.click()
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true')
  await selectRuns(page, 12, 0)
  await bar(page).getByRole('button', { name: 'Anotar' }).click()
  await expect(page.getByRole('textbox', { name: 'Nota' })).toBeFocused()
  await page.keyboard.type('Voltar aqui')
  await page.getByRole('button', { name: 'Concluir' }).click()
  await page.getByRole('button', { name: 'Voltar à página 1' }).click()
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false')

  await openNotes(page)
  await expect(list(page).getByRole('listitem')).toHaveCount(2)
  await page.getByLabel('Mostrar').selectOption('bookmarks')
  await expect(list(page).getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('Mostrar').selectOption('notes')
  await expect(list(page)).toContainText('Voltar aqui')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^O[ _]Romance[ _]de[ _]Teste\.md$/)
  const markdown = await read(file)
  expect(markdown).toContain('## Capítulo 2')
  expect(markdown).toContain('**Marcador**, página 12')
  expect(markdown).toContain('> Romance, página 12\n\nPágina 12, amarelo\n\n**Nota:** Voltar aqui')

  await list(page).getByRole('button', { name: /Voltar aqui/ }).click()
  await expectPage(page, 12)
  await expect(page.getByRole('button', { name: 'Voltar à página 1' })).toBeVisible()
})

test('nota solta em PDF digitalizado', async ({ page }) => {
  await startReading(page, 'digitalizado', 'Livro Digitalizado')
  await openNotes(page)
  await page.getByRole('button', { name: 'Nota', exact: true }).click()
  await expect(page.getByText('Toque no ponto da página')).toBeVisible()
  await tapAt(page, 0.5, 0.45)
  await expect(page.getByRole('textbox', { name: 'Nota' })).toBeFocused()
  await page.keyboard.type('Ver figura')
  await page.keyboard.press('Escape')
  const pin = pageFrame(page, 1).getByRole('button', { name: 'Nota: Ver figura' })
  const box = (await pin.boundingBox())!
  const { width, height } = page.viewportSize()!
  // Com o painel aberto no desktop, a página não fica no centro da janela.
  expect(Math.abs(box.x + box.width / 2 - width * 0.5)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - height * 0.45)).toBeLessThan(2)

  await pin.click()
  await page.getByRole('textbox', { name: 'Nota' }).fill('')
  await page.getByRole('button', { name: 'Concluir' }).click()
  await expect(pin).toHaveCount(0)
  await expectPage(page, 1)
})

test('backup leva as anotações para outra instalação', async ({ page, browser, browserName }) => {
  await startReading(page)
  await selectRuns(page, 1, 0)
  await bar(page).getByRole('button', { name: 'Destacar em verde' }).click()
  await expect(marks(page)).toHaveCount(1)
  await hideControls(page)
  await page.getByRole('button', { name: 'Voltar à biblioteca' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Salvar backup' }).click()
  const path = await (await download).path()

  // A aba privada do WebKit não guarda PDFs: lá, apaga os dados e usa a mesma sessão.
  let other = page
  if (browserName === 'webkit') {
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.deleteDatabase('marginalia')
          request.onsuccess = resolve
        }),
    )
    await page.reload()
  } else {
    other = await browser.newPage()
    await other.goto('/')
  }
  await expect(other.getByRole('heading', { name: 'Sua estante está vazia' })).toBeVisible()
  await other.getByTestId('backup-input').setInputFiles({
    name: 'x.json',
    mimeType: 'application/json',
    buffer: await readFile(path),
  })
  await expect(other.getByText('Backup importado: 1 livro e 1 anotação.')).toBeVisible()
  await expect(other.getByRole('img', { name: 'Não baixado neste aparelho' })).toBeVisible()
  await addBooks(other, 'romance')
  await expect(other.getByRole('img', { name: 'Não baixado neste aparelho' })).toBeHidden()
  await openBook(other, 'O Romance de Teste')
  await expect(marks(other)).toHaveCount(1)
})
