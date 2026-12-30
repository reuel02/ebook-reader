import { mergeLineRects, type Rect } from '@/core/reader/rects'
import { anchorRangeOnPage } from '@/core/text/anchor'
import type { Annotation } from '@/data/schema'
import type { PageTextLayer } from './textSelection'

/** Retângulos de um trecho, em pixels da tela, medidos no texto invisível. */
function measure({ runs, starts }: PageTextLayer, from: number, to: number): Rect[] {
  const rects: Rect[] = []
  const range = document.createRange()
  runs.forEach((run, i) => {
    const start = starts[i]!
    const node = run.firstChild
    if (!node || !run.isConnected) return
    const length = run.textContent.length
    const begin = Math.max(0, from - start)
    const end = Math.min(length, to - start)
    if (begin >= end) return
    range.setStart(node, begin)
    range.setEnd(node, end)
    // DOMRect não pode ser copiado com spread: os campos são getters.
    for (const { left, top, right, bottom } of range.getClientRects()) {
      rects.push({ left, top, right, bottom })
    }
  })
  return mergeLineRects(rects)
}

/** Põe um elemento sobre um retângulo, com medidas relativas à página. */
function placeOver(element: HTMLElement, rect: Rect, bounds: DOMRect): void {
  element.style.left = `${((rect.left - bounds.left) / bounds.width) * 100}%`
  element.style.top = `${((rect.top - bounds.top) / bounds.height) * 100}%`
  element.style.width = `${((rect.right - rect.left) / bounds.width) * 100}%`
  element.style.height = `${((rect.bottom - rect.top) / bounds.height) * 100}%`
}

/** Pinta os destaques de uma página, com medidas relativas a ela. */
export function paintHighlights(
  host: HTMLElement,
  page: HTMLElement,
  layer: PageTextLayer,
  annotations: readonly Annotation[],
): void {
  const bounds = page.getBoundingClientRect()
  const marks: HTMLElement[] = []
  for (const { id, anchor, color, note } of annotations) {
    if (!anchor || !color) continue
    const range = anchorRangeOnPage(anchor, layer.page, layer.text)
    if (!range) continue
    for (const rect of measure(layer, ...range)) {
      const mark = document.createElement('span')
      mark.dataset.highlight = id
      if (note.trim()) mark.className = 'has-note'
      mark.style.setProperty('--color', `var(--hl-${color})`)
      placeOver(mark, rect, bounds)
      marks.push(mark)
    }
  }
  host.replaceChildren(...marks)
}

/** Marca o resultado da busca em que a pessoa está. */
export function paintFound(
  host: HTMLElement,
  page: HTMLElement,
  layer: PageTextLayer,
  range: [number, number] | undefined,
): void {
  const bounds = page.getBoundingClientRect()
  const rects = range ? measure(layer, ...range) : []
  host.replaceChildren(
    ...rects.map((rect) => {
      const mark = document.createElement('span')
      mark.className = 'found'
      placeOver(mark, rect, bounds)
      return mark
    }),
  )
}

/** Folga em volta do destaque, porque a linha é mais fina que o dedo. */
const TOUCH_SLACK = 6

/** Destaque sob um ponto da tela; se houver vários, o último criado. */
export function highlightAt(root: HTMLElement, x: number, y: number): string | undefined {
  let found: string | undefined
  for (const mark of root.querySelectorAll<HTMLElement>('[data-highlight]')) {
    // No modo texto uma marca passa por várias linhas: cada uma tem seu retângulo.
    const isUnder = [...mark.getClientRects()].some(
      (rect) =>
        x >= rect.left - TOUCH_SLACK &&
        x <= rect.right + TOUCH_SLACK &&
        y >= rect.top - TOUCH_SLACK &&
        y <= rect.bottom + TOUCH_SLACK,
    )
    if (isUnder) found = mark.dataset.highlight
  }
  return found
}

/** Página e posição relativa nela sob um ponto da tela. */
export function pagePointAt(
  root: HTMLElement,
  x: number,
  y: number,
): { page: number; point: { x: number; y: number } } | undefined {
  for (const frame of root.querySelectorAll<HTMLElement>('[data-page]')) {
    const visible = frame.getBoundingClientRect()
    if (x < visible.left || x > visible.right || y < visible.top || y > visible.bottom) continue
    const full = frame.querySelector('[data-page-full]')!.getBoundingClientRect()
    return {
      page: Number(frame.dataset.page),
      point: { x: (x - full.left) / full.width, y: (y - full.top) / full.height },
    }
  }
  return undefined
}
