import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from './test'
import { addBooks, openBook } from './helpers'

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
}
