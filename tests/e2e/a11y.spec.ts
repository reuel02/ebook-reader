import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from './test'
import { addBooks, openBook, startReading } from './helpers'

async function expectAccessible(page: Page) {
  // O texto invisível sobre a página do PDF não tem contraste, de propósito.
  const { violations } = await new AxeBuilder({ page }).exclude('.textLayer').analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join('\n')}`)).toEqual([])
}

for (const theme of ['light', 'sepia', 'dark']) {
  test(`biblioteca e leitor acessíveis no tema ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('prefs', JSON.stringify({ theme: t }))
    }, theme)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await addBooks(page, 'romance', 'corrompido')
    await expect(page.getByText('corrompido ou não é um PDF')).toBeVisible()
    await expectAccessible(page)
    await openBook(page, 'O Romance de Teste')
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Marcar esta página' }).click()
    await page.getByRole('button', { name: 'Notas', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Anotações do livro' })).toBeVisible()
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.getByRole('searchbox').fill('página 3')
    const results = page.getByRole('list', { name: 'Resultados da busca' }).getByRole('button')
    await expect(results).toHaveCount(11)
    await expectAccessible(page)
    await results.first().click()
    await expect(page.locator('.found').first()).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Encerrar a busca' }).click()
    if (await page.getByRole('button', { name: 'Fechar painel' }).isVisible()) {
      await page.getByRole('button', { name: 'Fechar painel' }).click()
    } else await page.keyboard.press('m')
    await page.getByRole('button', { name: 'Aparência' }).click()
    await expectAccessible(page)
    await page.getByText('Texto', { exact: true }).click()
    await expect(page.locator('[data-text-view] [data-o]').first()).toBeAttached()
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      const run = document.querySelector('[data-section] p [data-o]')!.firstChild!
      document.getSelection()!.setBaseAndExtent(run, 0, run, 30)
    })
    await page.getByRole('button', { name: 'Destacar em azul' }).click()
    await expect(page.locator('[data-text-view] mark')).toBeAttached()
    await expectAccessible(page)
  })

  test(`coleções e estatísticas acessíveis no tema ${theme}`, async ({ page }) => {
    await page.addInitScript((t) => {
      localStorage.setItem('prefs', JSON.stringify({ theme: t, seenReaderHint: true }))
    }, theme)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.clock.install({ time: new Date('2026-03-10T15:00:00') })
    await startReading(page)
    await page.clock.runFor(120_000)
    await page.getByRole('button', { name: 'Voltar à biblioteca' }).click()
    await page.getByRole('button', { name: 'Criar uma coleção' }).click()
    await page.getByLabel('Nome').fill('Ficção')
    await page.getByRole('checkbox').check()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(page.getByText('Ficção (1)')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('button', { name: 'Ver estatísticas' }).click()
    await page.getByText('Ver em tabela').click()
    await expectAccessible(page)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Detalhes de O Romance de Teste' }).click()
    await expect(page.getByText('Tempo de leitura: 2 min')).toBeVisible()
    await expectAccessible(page)
  })
}
