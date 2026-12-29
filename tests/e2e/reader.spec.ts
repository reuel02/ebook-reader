import { expect, test, type Page } from '@playwright/test'
import {
  expectPage,
  expectRendered,
  expectSavedPage,
  hideControls,
  startReading,
  tapAt,
} from './helpers'

const panelButton = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Controles de leitura' }).getByRole('button', { name })

async function goToPage(page: Page, n: number) {
  await hideControls(page)
  await panelButton(page, 'Página').click()
  await page.getByLabel(/Página de 1 a/).fill(String(n))
  await page.getByRole('button', { name: 'Ir', exact: true }).click()
}

/** Simula os dedos na tela; o Playwright só oferece o toque simples. */
async function touch(page: Page, type: string, points: [number, number][]) {
  await page.evaluate(
    ([type, points]) => {
      const [x, y] = points[0] ?? [200, 400]
      const target = document.elementFromPoint(x, y)!
      const touches = points.map(
        ([clientX, clientY], identifier) => new Touch({ identifier, target, clientX, clientY }),
      )
      const scope = window as unknown as { lastTouches?: Touch[] }
      const init = { bubbles: true, cancelable: true, touches, targetTouches: touches }
      const origin = scope.lastTouches?.[0]?.target ?? target
      origin.dispatchEvent(
        new TouchEvent(type, {
          ...init,
          changedTouches: touches.length ? touches : (scope.lastTouches ?? []),
        }),
      )
      scope.lastTouches = touches.length ? touches : undefined
    },
    [type, points] as const,
  )
}

test('vira a página por toque e teclado e reabre no mesmo ponto', async ({ page }) => {
  await startReading(page)
  await tapAt(page, 0.97)
  await expectPage(page, 2)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expectPage(page, 4)
  await tapAt(page, 0.03)
  await expectPage(page, 3)
  await expectRendered(page, 3)
  await expectSavedPage(page, 3)

  await expect.poll(() => page.evaluate(() => localStorage.getItem('openBook'))).not.toBeNull()
  // O app instalado sempre reabre em "/": deve cair direto no livro.
  await page.goto('/')
  await expect(page).toHaveURL(/\/livro\//)
  await expectPage(page, 3)
  await expectRendered(page, 3)

  // Sair para a biblioteca é uma escolha: aí ela é a próxima tela inicial.
  await hideControls(page)
  await page.getByRole('button', { name: 'Voltar à biblioteca' }).click()
  await expect(page.getByRole('region', { name: 'Continuar lendo' })).toContainText('Página 3 de 40')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Continuar lendo' })).toBeVisible()
})

test('salta pelo sumário e pela página, e volta ao ponto de antes', async ({ page }) => {
  await startReading(page)
  await tapAt(page, 0.97)
  await hideControls(page)
  await panelButton(page, 'Sumário').click()
  await page.getByRole('button', { name: /Capítulo 3/ }).click()
  await expectPage(page, 21)
  await expectRendered(page, 21)
  const back = page.getByRole('button', { name: 'Voltar à página 2' })
  await expect(back).toBeVisible()
  await back.click()
  await expectPage(page, 2)
  await expect(back).toBeHidden()
})

test('a barra de navegação muda a página ao soltar', async ({ page }) => {
  await startReading(page)
  await hideControls(page)
  const slider = page.getByRole('slider', { name: 'Navegar pelo livro' })
  await slider.focus()
  await slider.press('End')
  await expectPage(page, 40)
  await expectRendered(page, 40)
})

test('rolagem contínua guarda o ponto exato e troca de modo sem se perder', async ({ page }) => {
  await startReading(page)
  await goToPage(page, 12)
  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText('Rolagem', { exact: true }).click()
  await page.keyboard.press('Escape')
  await expectRendered(page, 12)

  const scroller = page.locator('[data-scroller]')
  await scroller.evaluate((el) => el.scrollBy(0, 1500))
  await expect(page.getByTestId('page-status')).not.toHaveText(/^12 /)
  const n = Number((await page.getByTestId('page-status').textContent())!.split(' ')[0])
  await expectSavedPage(page, n)
  await page.waitForTimeout(500)
  const before = await scroller.evaluate((el) => el.scrollTop)
  await page.reload()
  await expectRendered(page, n)
  const after = await page.locator('[data-scroller]').evaluate((el) => el.scrollTop)
  expect(Math.abs(after - before)).toBeLessThan(3)
})

test('livro de 600 páginas: navega rápido e mantém poucos canvas', async ({ page }) => {
  await startReading(page, 'longo', 'Livro Longo')
  await goToPage(page, 599)
  await expectRendered(page, 599)
  await expect.poll(() => page.locator('.page-canvas canvas').count()).toBeLessThanOrEqual(3)

  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText('Rolagem', { exact: true }).click()
  await page.keyboard.press('Escape')
  const scroller = page.locator('[data-scroller]')
  for (const ratio of [0.1, 0.9, 0.3, 0.7, 0.5]) {
    await scroller.evaluate((el, r) => (el.scrollTop = el.scrollHeight * r), ratio)
  }
  await expect(page.getByTestId('page-status')).toHaveText(/^30\d /)
  const n = Number((await page.getByTestId('page-status').textContent())!.split(' ')[0])
  await expectRendered(page, n)
  expect(await page.locator('[data-page]').count()).toBeLessThan(12)
})

test('conclui o livro ao chegar ao fim lendo', async ({ page }) => {
  await startReading(page, 'curto', 'curto')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expectPage(page, 3)
  await hideControls(page)
  await page.getByRole('button', { name: 'Voltar à biblioteca' }).click()
  await expect(page.getByRole('list', { name: 'Livros' })).toContainText('Concluído')
})

test('troca o tema e lembra a escolha', async ({ page }) => {
  await startReading(page)
  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText('Escuro', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('corta as margens sem perder a página', async ({ page }) => {
  await startReading(page)
  const canvas = page.getByRole('group', { name: 'Página 1', exact: true }).locator('canvas')
  const before = (await canvas.boundingBox())!.width
  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText('Cortar margens').click()
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeGreaterThan(before * 1.2)
  await expectPage(page, 1)
})

test('seleciona e copia texto, e tocar fora só desfaz a seleção', async ({
  page,
  context,
  browserName,
}) => {
  await startReading(page)
  const run = page
    .getByRole('group', { name: 'Página 1', exact: true })
    .locator('.textLayer span')
    .first()
  await run.evaluate((el) => document.getSelection()!.selectAllChildren(el))
  const bar = page.getByRole('toolbar', { name: 'Texto selecionado' })
  await expect(bar).toContainText('Romance, página 1')
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await bar.getByRole('button', { name: 'Copiar' }).click()
    await expect(bar.getByRole('button', { name: 'Copiado' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Romance, página 1')
  }
  await tapAt(page, 0.97, 0.3)
  await expectPage(page, 1)
})

test.describe('gestos', () => {
  test.skip(({ isMobile }) => !isMobile, 'só no celular')
  // O Safari não permite criar eventos de toque por código.
  test.skip(({ browserName }) => browserName === 'webkit')

  test('desliza para virar', async ({ page }) => {
    await startReading(page)
    await touch(page, 'touchstart', [[300, 400]])
    await touch(page, 'touchmove', [[250, 402]])
    await touch(page, 'touchmove', [[120, 404]])
    await touch(page, 'touchend', [])
    await expectPage(page, 2)
    await touch(page, 'touchstart', [[100, 400]])
    await touch(page, 'touchmove', [[160, 400]])
    await touch(page, 'touchmove', [[320, 400]])
    await touch(page, 'touchend', [])
    await expectPage(page, 1)
  })

  test('pinça amplia e mantém o ponto sob os dedos', async ({ page }) => {
    await startReading(page)
    const frame = page.getByRole('group', { name: 'Página 1', exact: true })
    const before = (await frame.boundingBox())!
    const focus = { x: 150, y: 350 }
    const fraction = {
      x: (focus.x - before.x) / before.width,
      y: (focus.y - before.y) / before.height,
    }
    await touch(page, 'touchstart', [[100, 350], [200, 350]])
    await touch(page, 'touchmove', [[50, 350], [250, 350]])
    await touch(page, 'touchend', [])
    const after = (await frame.boundingBox())!
    expect(after.width / before.width).toBeCloseTo(2, 1)
    expect(after.x + fraction.x * after.width).toBeCloseTo(focus.x, -0.5)
    expect(after.y + fraction.y * after.height).toBeCloseTo(focus.y, -0.5)
  })
})
