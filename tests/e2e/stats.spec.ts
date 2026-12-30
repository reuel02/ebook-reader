import { expectPage, expectRendered, hideControls, startReading } from './helpers'
import { expect, test, type Page } from './test'

/** Lê uma página por minuto. */
async function readPages(page: Page, from: number, count: number) {
  for (let n = from; n < from + count; n++) {
    await page.clock.runFor(60_000)
    await page.keyboard.press('ArrowRight')
    await expectPage(page, n + 1)
  }
}

async function backToLibrary(page: Page) {
  await hideControls(page)
  await page.getByRole('button', { name: 'Voltar à biblioteca' }).click()
}

test('conta o tempo de leitura e estima quanto falta', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-03-10T15:00:00') })
  await startReading(page)
  await readPages(page, 1, 6)
  await hideControls(page)
  // Faltam 34 páginas. O minuto da página em leitura também entra no ritmo.
  await expect(page.getByText('Tempo restante: cerca de 40 min')).toBeVisible()

  // Parado na mesma página: só os primeiros 3 minutos contam.
  await page.clock.runFor(20 * 60_000)
  await page.getByRole('button', { name: 'Voltar à biblioteca' }).click()
  await expect(page.getByText('9 min de leitura hoje')).toBeVisible()

  await page.getByRole('button', { name: 'Ver estatísticas' }).click()
  const chart = page.getByRole('slider', { name: 'Tempo de leitura por dia' })
  await expect(chart).toHaveAttribute('aria-valuetext', 'terça-feira, 10 de março: 9 min')
  await chart.press('ArrowLeft')
  await expect(chart).toHaveAttribute('aria-valuetext', 'segunda-feira, 9 de março: sem leitura')
  await page.getByText('30 dias').click()
  await expect(page.getByText('Total: 9 min.')).toBeVisible()
  await page.getByText('Ver em tabela').click()
  await expect(page.getByRole('row', { name: /10 de mar.* 9 min/ })).toBeVisible()
})

test('não conta o tempo com o app em segundo plano', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-03-10T15:00:00') })
  await startReading(page)
  await readPages(page, 1, 2)
  const setVisibility = (state: string) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)
  await setVisibility('hidden')
  await page.clock.runFor(10 * 60_000)
  await setVisibility('visible')
  await page.clock.runFor(60_000)
  await backToLibrary(page)
  await expect(page.getByText('3 min de leitura hoje')).toBeVisible()
})

test('o livro lido até o fim aparece entre os concluídos', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-03-10T15:00:00') })
  await startReading(page, 'curto', 'curto')
  await readPages(page, 1, 2)
  await expectRendered(page, 3)
  await backToLibrary(page)
  await page.getByRole('button', { name: 'Ver estatísticas' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: '10/03/2026' })).toContainText('curto')
  await expect(page.getByText('1 este ano')).toBeVisible()
})
