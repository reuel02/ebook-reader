import { sentence } from './fixtures'
import {
  addBooks,
  expectRendered,
  expectSavedPage,
  goToPage,
  hideControls,
  panelButton,
  startReading,
  tapAt,
  touch,
} from './helpers'
import { expect, test, type Page } from './test'

const view = (page: Page) => page.locator('[data-text-view]')
const marks = (page: Page) => view(page).locator('mark')
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Texto selecionado' })

/** Texto que está de fato na tela, na ordem da leitura. */
const visibleText = (page: Page) =>
  view(page).evaluate((root) => {
    const bounds = root.getBoundingClientRect()
    let text = ''
    const range = document.createRange()
    const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let block: Element | null = null
    while (nodes.nextNode()) {
      const node = nodes.currentNode as Text
      const own = node.parentElement!.closest('.flow > *')
      if (own !== block) text += ' '
      block = own
      for (const { index, 0: part } of node.data.matchAll(/\s+|\S+/g)) {
        if (!part.trim()) {
          text += ' '
          continue
        }
        range.setStart(node, index)
        range.setEnd(node, index + part.length)
        const rect = range.getClientRects()[0]!
        const isVisible =
          rect.left >= bounds.left - 1 &&
          rect.right <= bounds.right + 1 &&
          rect.top >= bounds.top - 1 &&
          rect.bottom <= bounds.bottom + 1
        if (isVisible) text += part
      }
    }
    return text.replace(/\s+/g, ' ').trim()
  })

/** Números das frases na tela. */
const sentencesOn = async (page: Page) =>
  [...(await visibleText(page)).matchAll(/ (\d+)\./g)].map((m) => Number(m[1]))

const statusPage = async (page: Page) =>
  Number(/^\d+/.exec((await page.getByTestId('page-status').textContent())!)![0])

async function startTextMode(page: Page, name = 'estrada', title = 'A Estrada') {
  await startReading(page, name, title)
  await page.keyboard.press('t')
  await expect(view(page).locator('[data-section]').first()).toBeVisible()
}

async function setFlow(page: Page, label: 'Páginas' | 'Rolagem') {
  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText(label, { exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Aparência' })).toBeHidden()
  await hideControls(page)
}

/** Seleciona uma frase inteira, que pode estar partida em vários trechos. */
async function selectSentence(page: Page, n: number) {
  await view(page).evaluate((root, wanted) => {
    let text = ''
    const at: [Text, number][] = []
    for (const run of root.querySelectorAll('[data-o]:not([data-figure])')) {
      const node = run.firstChild as Text
      const previous = run.previousSibling
      if (previous instanceof Text) {
        text += ' '
        at.push([node, 0])
      }
      for (let i = 0; i < node.data.length; i++) {
        text += /\s/.test(node.data[i]!) ? ' ' : node.data[i]!
        at.push([node, i])
      }
    }
    const start = text.indexOf(wanted)
    if (start < 0) throw new Error(`Não achei: ${wanted}`)
    const [first, from] = at[start]!
    const [last, to] = at[start + wanted.length - 1]!
    document.getSelection()!.setBaseAndExtent(first, from, last, to + 1)
  }, sentence(n))
}

test('mostra o texto corrido, limpo, do começo ao fim', async ({ page }) => {
  await startTextMode(page)
  await expect(view(page).getByRole('heading', { name: 'Capítulo 1' })).toBeVisible()
  const seen: string[] = []
  let screens = 0
  for (; screens < 200; screens++) {
    const text = await visibleText(page)
    if (text === seen.at(-1)) break
    seen.push(text)
    await page.keyboard.press('ArrowRight')
  }
  const all = seen.join(' ')
  expect(all).not.toMatch(/A ESTRADA|Beto Autor|\p{L}-(\s|\p{Ll})/u)
  const count = Math.max(...[...all.matchAll(/ (\d+)\./g)].map((m) => Number(m[1]))) + 1
  expect(count).toBeGreaterThan(300)
  // Todas as frases, uma vez só e na ordem, atravessando telas, páginas e seções.
  let from = 0
  for (let n = 0; n < count; n++) {
    const at = all.indexOf(sentence(n), from)
    expect(at, `frase ${n}`).toBeGreaterThanOrEqual(0)
    from = at + 1
  }
  await expect(page.getByTestId('page-status')).toHaveText(/^(\d+) de \1$/)
})

test('volta pelo mesmo caminho e mantém o ponto ao trocar de modo', async ({ page }) => {
  await startTextMode(page)
  const seen = [await visibleText(page)]
  for (let i = 0; i < 14; i++) {
    await tapAt(page, 0.97)
    await expect.poll(() => visibleText(page)).not.toBe(seen.at(-1))
    seen.push(await visibleText(page))
  }
  for (let i = 13; i >= 7; i--) {
    await tapAt(page, 0.03)
    await expect.poll(() => visibleText(page)).toBe(seen[i])
  }
  const n = await statusPage(page)
  expect(n).toBeGreaterThan(1)

  await hideControls(page)
  await page.getByRole('button', { name: 'Voltar ao modo página' }).click()
  await expectRendered(page, n)
  await page.getByRole('button', { name: 'Ler no modo texto' }).click()
  await expect.poll(() => visibleText(page)).toBe(seen[7])
})

test('desliza entre telas e capítulos e muda a letra com a pinça', async ({ page, browserName, isMobile }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'TouchEvent só se constrói no Chromium')
  await startTextMode(page)
  const swipe = async (from: number, to: number) => {
    await touch(page, 'touchstart', [[from, 400]])
    await touch(page, 'touchmove', [[(from + to) / 2, 402]])
    await touch(page, 'touchmove', [[to, 402]])
    await touch(page, 'touchend', [])
  }
  await hideControls(page)
  await panelButton(page, 'Sumário').click()
  await page.getByRole('button', { name: /Capítulo 2/ }).click()
  const heading = view(page).getByRole('heading', { name: 'Capítulo 2' })
  await expect(heading).toBeInViewport()
  const start = await visibleText(page)
  await swipe(100, 320)
  await expect(heading).not.toBeInViewport()
  await expect(view(page).getByText('A página 8 é uma imagem')).toBeInViewport()
  await swipe(320, 100)
  await expect.poll(() => visibleText(page)).toBe(start)

  // Dois deslizes seguidos, sem esperar a animação do primeiro.
  await swipe(320, 100)
  await swipe(100, 320)
  await page.waitForTimeout(400)
  expect(await visibleText(page)).toBe(start)

  const size = () =>
    view(page).locator('.flow').first().evaluate((e) => getComputedStyle(e).fontSize)
  expect(await size()).toBe('19px')
  await touch(page, 'touchstart', [[150, 400], [250, 400]])
  await touch(page, 'touchmove', [[130, 400], [280, 400]])
  await touch(page, 'touchend', [])
  expect(await size()).toBe('29px')
  await expect(heading).toBeInViewport()
})

test('reabre no modo texto, na mesma tela', async ({ page }) => {
  await startTextMode(page)
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight')
  const text = await visibleText(page)
  await expectSavedPage(page, await statusPage(page))
  await page.reload()
  await expect.poll(() => visibleText(page)).toBe(text)
})

test('mudar a letra não perde o ponto de leitura', async ({ page }) => {
  await startTextMode(page)
  await goToPage(page, 6)
  await page.keyboard.press('ArrowRight')
  const [first] = await sentencesOn(page)
  for (const key of ['+', '+', '+', '+', '-']) await page.keyboard.press(key)
  await expect.poll(() => sentencesOn(page)).toContain(first)

  await hideControls(page)
  await panelButton(page, 'Aparência').click()
  await page.getByText('Sem serifa').click()
  await page.getByText('Largas').click()
  await page.getByText('Maior').click()
  await page.keyboard.press('Escape')
  await expect
    .poll(() => view(page).locator('.flow').first().evaluate((e) => getComputedStyle(e).fontFamily))
    .toContain('Atkinson')
  await expect.poll(async () => (await sentencesOn(page))[0] ?? first! + 1).toBeLessThanOrEqual(first! + 1)
})

test('o destaque vale nos dois modos', async ({ page }) => {
  await startTextMode(page)
  await goToPage(page, 3)
  // A primeira da tela pode ter começado na anterior.
  const [, n] = await sentencesOn(page)
  await selectSentence(page, n!)
  await bar(page).getByRole('button', { name: 'Destacar em verde' }).click()
  await expect(marks(page).first()).toBeVisible()
  expect((await marks(page).allTextContents()).join('').replace(/\s+/g, '')).toContain(String(n))

  // No modo página, a marca cobre o mesmo texto.
  await page.keyboard.press('t')
  const highlight = page.locator('.highlights [data-highlight]')
  await expect(highlight.first()).toBeAttached()

  // Um destaque novo, feito no modo página, aparece no modo texto.
  const frame = page.getByRole('group', { name: 'Página 3', exact: true })
  await expect(frame.locator('.textLayer .endOfContent')).toBeAttached()
  const quote = await frame.evaluate((root) => {
    const run = [...root.querySelectorAll('.textLayer > span')].filter((e) => e.textContent.length > 20).at(-3)!
    document.getSelection()!.setBaseAndExtent(run.firstChild!, 0, run.firstChild!, 15)
    return run.textContent.slice(0, 15)
  })
  await bar(page).getByRole('button', { name: 'Destacar em rosa' }).click()
  await page.keyboard.press('t')
  const pink = view(page).locator('mark[style*="hl-pink"]')
  await expect(pink.first()).toBeAttached()
  expect((await pink.allTextContents()).join('')).toBe(quote.trim())

  // Tocar na marca abre a edição.
  // A marca pode ter duas linhas: toca no começo da primeira.
  const box = await marks(page).first().evaluate((e) => {
    const { x, y } = e.getClientRects()[0]!
    return { x, y }
  })
  const { width, height } = page.viewportSize()!
  await tapAt(page, (box.x + 8) / width, (box.y + 8) / height)
  await expect(page.getByRole('dialog', { name: /^Destaque, página/ })).toBeVisible()
})

test('o trecho que atravessa páginas é guardado sem cabeçalho nem hífen', async ({ page }) => {
  await startTextMode(page)
  // Uma frase com pedaços de duas páginas.
  const n = await view(page).evaluate((root) => {
    for (const block of root.querySelectorAll('p')) {
      const runs = [...block.querySelectorAll<HTMLElement>('[data-o]')]
      const i = runs.findIndex((r, i) => i > 0 && r.dataset.p !== runs[i - 1]!.dataset.p)
      if (i > 0) return Number(/(\d+)\./.exec(runs.slice(i).map((r) => r.textContent).join(' '))![1])
    }
    return -1
  })
  await selectSentence(page, n)
  await bar(page).getByRole('button', { name: 'Destacar em azul' }).click()
  await expect(marks(page).first()).toBeAttached()
  await hideControls(page)
  await panelButton(page, 'Notas').click()
  await expect(page.getByRole('list', { name: 'Anotações do livro' })).toContainText(sentence(n))
})

test('rolagem contínua: anda, volta e abre no ponto certo', async ({ page }) => {
  await startTextMode(page)
  await setFlow(page, 'Rolagem')
  const scroller = page.locator('[data-scroller]')
  await goToPage(page, 14)
  await expect.poll(() => statusPage(page)).toBe(14)
  const [first] = await sentencesOn(page)

  // Subir revela seções ainda não medidas: o texto na tela não pode pular.
  let smallest = first!
  for (let i = 0; i < 25; i++) {
    const before = await sentencesOn(page)
    await scroller.evaluate((e) => e.scrollBy(0, -300))
    await page.waitForTimeout(60)
    const after = await sentencesOn(page)
    if (before.length && after.length) {
      expect(after[0]!).toBeLessThanOrEqual(before[0]!)
      expect(before[0]! - after[0]!).toBeLessThan(12)
      smallest = after[0]!
    }
  }
  expect(smallest).toBeLessThan(first!)

  await page.keyboard.press('Home')
  await expect(view(page).getByRole('heading', { name: 'Capítulo 1' })).toBeInViewport()
  await expect.poll(() => scroller.evaluate((e) => e.scrollTop)).toBeLessThan(40)
  await page.keyboard.press('End')
  await expect(page.getByTestId('page-status')).toHaveText(/^(\d+) de \1$/)
})

test('sumário e página com imagem', async ({ page }) => {
  await startTextMode(page)
  await hideControls(page)
  await panelButton(page, 'Sumário').click()
  await page.getByRole('button', { name: /Capítulo 2/ }).click()
  await expect(view(page).getByRole('heading', { name: 'Capítulo 2' })).toBeInViewport()
  const chapter = await statusPage(page)

  await page.keyboard.press('ArrowLeft')
  const show = view(page).getByRole('button', { name: `Ver a página ${chapter - 1}` })
  await show.click()
  await expectRendered(page, chapter - 1)
})

test('PDF digitalizado avisa e fica no modo página', async ({ page }) => {
  await startReading(page, 'digitalizado', 'Livro Digitalizado')
  await hideControls(page)
  await page.getByRole('button', { name: 'Ler no modo texto' }).click()
  await expect(page.getByText('Este PDF é digitalizado')).toBeVisible()
  await expect(view(page)).toHaveCount(0)
  await panelButton(page, 'Aparência').click()
  await expect(page.getByRole('group', { name: 'Modo' })).toHaveCount(0)
})

test('livro de 600 páginas abre no meio sem demora', async ({ page }) => {
  await page.goto('/')
  await addBooks(page, 'longo')
  await page.getByRole('list', { name: 'Livros' }).getByRole('link').click()
  await expectRendered(page, 1)
  await hideControls(page)
  await goToPage(page, 455)
  await expectRendered(page, 455)
  const start = Date.now()
  await page.keyboard.press('t')
  await expect.poll(() => visibleText(page)).toContain('Longo, página 455')
  expect(Date.now() - start).toBeLessThan(5000)
  expect(await page.locator('[data-section]').count()).toBeLessThanOrEqual(3)
})
