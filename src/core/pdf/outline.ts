import type { PDFDocumentProxy } from 'pdfjs-dist'

export interface OutlineEntry {
  id: string
  title: string
  level: number
  page: number | null
}

type OutlineNode = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number]
type PageRef = Parameters<PDFDocumentProxy['getPageIndex']>[0]

async function resolvePage(doc: PDFDocumentProxy, dest: unknown): Promise<number | null> {
  try {
    const target: unknown = typeof dest === 'string' ? await doc.getDestination(dest) : dest
    if (!Array.isArray(target)) return null
    const ref: unknown = target[0]
    const index = typeof ref === 'number' ? ref : await doc.getPageIndex(ref as PageRef)
    return index >= 0 && index < doc.numPages ? index + 1 : null
  } catch {
    return null
  }
}

/** Sumário do PDF em lista, na ordem do livro e com a página de cada item. */
export async function readOutline(doc: PDFDocumentProxy): Promise<OutlineEntry[]> {
  const roots = ((await doc.getOutline()) as OutlineNode[] | null) ?? []
  const nodes: { node: OutlineNode; level: number }[] = []
  const visit = (list: OutlineNode[], level: number) => {
    for (const node of list) {
      nodes.push({ node, level })
      visit(node.items as OutlineNode[], level + 1)
    }
  }
  visit(roots, 0)
  const entries = await Promise.all(
    nodes.map(async ({ node, level }, i) => ({
      id: String(i),
      title: node.title.trim() || 'Sem título',
      level,
      page: await resolvePage(doc, node.dest),
    })),
  )
  return entries.filter((e) => e.page !== null)
}

/**
 * Páginas em que começam os capítulos. Livros divididos em poucas partes têm os
 * capítulos no segundo nível.
 */
export function chapterPages(entries: readonly OutlineEntry[]): number[] {
  const pagesAt = (level: number) => [
    ...new Set(entries.filter((e) => e.level <= level).map((e) => e.page!)),
  ]
  const top = pagesAt(0)
  return top.length < 4 ? pagesAt(1) : top
}

/** Item do sumário em que a página está: o último que começa até ela. */
export function currentEntry(entries: OutlineEntry[], page: number): OutlineEntry | undefined {
  return entries.reduce<OutlineEntry | undefined>(
    (best, e) => (e.page! <= page && (!best || e.page! >= best.page!) ? e : best),
    undefined,
  )
}
