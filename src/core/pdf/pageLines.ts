import type { PageViewport, PDFDocumentProxy } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { buildLines, type PageLines, type TextRunBox } from '@/core/reflow/lines'
import { loadPageContent } from './pageContent'

type LoadLines = (doc: PDFDocumentProxy, pageNumber: number) => Promise<PageLines>

/** São leves: ficam guardadas até fechar o livro. */
function cached(read: LoadLines): LoadLines {
  const caches = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageLines>>>()
  return (doc, pageNumber) => {
    const cache = caches.get(doc) ?? new Map<number, Promise<PageLines>>()
    caches.set(doc, cache)
    let promise = cache.get(pageNumber)
    if (!promise) {
      promise = read(doc, pageNumber)
      cache.set(pageNumber, promise)
      promise.catch(() => cache.delete(pageNumber))
    }
    return promise
  }
}

/** Só as linhas. Não diz se uma página sem texto é uma figura, o que custa caro. */
export const loadTextLines = cached(readPageLines)

/** Linhas de uma página, para o modo texto. */
export const loadPageLines = cached(async (doc, pageNumber) => {
  const lines = await loadTextLines(doc, pageNumber)
  if (lines.lines.length > 0) return lines
  return { ...lines, isFigure: await hasDrawing(await doc.getPage(pageNumber)) }
})

/** Páginas de `first` a `last`. Uma página ilegível conta como vazia. */
export async function loadLinesBetween(
  doc: PDFDocumentProxy,
  first: number,
  last: number,
  load = loadPageLines,
): Promise<Map<number, PageLines>> {
  const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const pages = await Promise.all(
    numbers.map((page) =>
      load(doc, page).catch(
        (): PageLines => ({ page, text: '', width: 1, height: 1, lines: [] }),
      ),
    ),
  )
  return new Map(pages.map((page) => [page.page, page]))
}

async function readPageLines(doc: PDFDocumentProxy, pageNumber: number): Promise<PageLines> {
  const [page, { runs, index }] = await Promise.all([
    doc.getPage(pageNumber),
    loadPageContent(doc, pageNumber),
  ])
  const viewport = page.getViewport({ scale: 1 })
  const boxes = runs.map((run, i) => toBox(run, index.starts[i]!, viewport))
  return {
    page: pageNumber,
    text: index.text,
    width: viewport.width,
    height: viewport.height,
    lines: buildLines(pageNumber, index.text, boxes),
  }
}

function toBox(run: TextItem, start: number, viewport: PageViewport): TextRunBox {
  const [a, b, c, d, e, f] = run.transform as [number, number, number, number, number, number]
  const [va, vb, vc, vd] = viewport.transform as [number, number, number, number]
  const [x, y] = viewport.convertToViewportPoint(e, f) as [number, number]
  // Direção da escrita e altura da letra depois do giro da página.
  const dx = a * va + b * vc
  const dy = a * vb + b * vd
  return {
    str: run.str,
    hasEOL: run.hasEOL,
    start,
    x,
    y,
    width: run.width * Math.hypot(va, vb),
    size: Math.hypot(c * va + d * vc, c * vb + d * vd),
    isHorizontal: dx > 0 && Math.abs(dy) < dx * 0.1,
  }
}

/** Só chamada em páginas sem texto, para separar uma figura de uma página em branco. */
async function hasDrawing(page: Awaited<ReturnType<PDFDocumentProxy['getPage']>>) {
  const { fnArray } = await page.getOperatorList()
  return fnArray.some((op) => DRAWING_OPS.has(op))
}

// Números de OPS no PDF.js: sombreado (62), imagens (83 a 90) e caminhos (91 e 94).
const DRAWING_OPS = new Set([62, 83, 84, 85, 86, 87, 88, 89, 90, 91, 94])
