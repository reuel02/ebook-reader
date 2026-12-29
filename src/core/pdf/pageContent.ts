import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import { buildPageText, offsetAtY, runAtOffset, type PageTextIndex } from '@/core/text/pageText'

export interface PageContent {
  content: TextContent
  runs: TextItem[]
  index: PageTextIndex
  /** Base de cada trecho, de 0 (topo da página) a 1. */
  bottoms: number[]
}

const MAX_CACHED = 12
const caches = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageContent>>>()

/**
 * Texto de uma página. A camada de seleção e as âncoras usam este mesmo
 * resultado, então a posição no DOM e a posição no texto sempre batem.
 */
export function loadPageContent(doc: PDFDocumentProxy, pageNumber: number): Promise<PageContent> {
  const cache = caches.get(doc) ?? new Map<number, Promise<PageContent>>()
  caches.set(doc, cache)
  const cached = cache.get(pageNumber)
  if (cached) return cached

  const promise = readPageContent(doc, pageNumber)
  cache.set(pageNumber, promise)
  promise.catch(() => cache.delete(pageNumber))
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!)
  return promise
}

async function readPageContent(doc: PDFDocumentProxy, pageNumber: number): Promise<PageContent> {
  const page = await doc.getPage(pageNumber)
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const runs = content.items.filter((item): item is TextItem => 'str' in item)
  return {
    content,
    runs,
    index: buildPageText(runs),
    bottoms: runs.map((run) => {
      const [, y] = viewport.convertToViewportPoint(
        run.transform[4] as number,
        run.transform[5] as number,
      ) as [number, number]
      return y / viewport.height
    }),
  }
}

export async function textOffsetAt(
  doc: PDFDocumentProxy,
  pageNumber: number,
  y: number,
): Promise<number | null> {
  const { runs, index, bottoms } = await loadPageContent(doc, pageNumber)
  return offsetAtY(runs, index, bottoms, y)
}

/** Altura, de 0 a 1, da linha em que uma posição do texto está. */
export async function yOfOffset(
  doc: PDFDocumentProxy,
  pageNumber: number,
  offset: number,
): Promise<number> {
  const { index, bottoms } = await loadPageContent(doc, pageNumber)
  return Math.max(0, bottoms[runAtOffset(index, offset)] ?? 0)
}
