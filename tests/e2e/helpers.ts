import { expect, type Page } from '@playwright/test'
import { fixture } from './fixtures'

export async function addBooks(page: Page, ...names: string[]) {
  await page.getByTestId('file-input').setInputFiles(names.map(fixture))
}

export async function openBook(page: Page, title: string) {
  await page.getByRole('list', { name: 'Livros' }).getByRole('link', { name: title }).click()
  await expectRendered(page, 1)
}

/** Espera a página estar visível e já desenhada. */
export async function expectRendered(page: Page, n: number) {
  const frame = page.getByRole('group', { name: `Página ${n}`, exact: true })
  await expect(frame).toBeInViewport()
  await expect(frame.locator('.page-canvas')).toHaveAttribute('data-rendered', 'true')
}

export async function expectPage(page: Page, n: number) {
  await expect(page.getByTestId('page-status')).toHaveText(new RegExp(`^${n} de `))
}

/** Toca numa posição relativa do leitor (0 a 1). */
export async function tapAt(page: Page, x: number, y = 0.5) {
  const { width, height } = page.viewportSize()!
  const isTouch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  if (isTouch) await page.touchscreen.tap(width * x, height * y)
  else await page.mouse.click(width * x, height * y)
}

export const hideControls = (page: Page) => tapAt(page, 0.5)

/** Importa um livro e o abre com os controles escondidos. */
export async function startReading(page: Page, name = 'romance', title = 'O Romance de Teste') {
  await page.goto('/')
  await addBooks(page, name)
  await openBook(page, title)
  await hideControls(page)
}

/** Espera a posição chegar ao banco, para simular o app sendo encerrado depois. */
export async function expectSavedPage(page: Page, n: number) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number | undefined>((resolve, reject) => {
            const request = indexedDB.open('marginalia')
            request.onerror = () => reject(new Error('Banco indisponível'))
            request.onsuccess = () => {
              const all = request.result
                .transaction('positions')
                .objectStore('positions')
                .getAll()
              all.onsuccess = () => {
                request.result.close()
                resolve((all.result as { page: number }[])[0]?.page)
              }
            }
          }),
      ),
    )
    .toBe(n)
}

export const panelButton = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Controles de leitura' }).getByRole('button', { name })

export async function goToPage(page: Page, n: number) {
  await hideControls(page)
  await panelButton(page, 'Página').click()
  const input = page.getByLabel(/Página de 1 a/)
  await expect(input).toBeFocused()
  await input.fill(String(n))
  await page.getByRole('button', { name: 'Ir', exact: true }).click()
}

/** Simula os dedos na tela; o Playwright só oferece o toque simples. */
export async function touch(page: Page, type: string, points: [number, number][]) {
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
