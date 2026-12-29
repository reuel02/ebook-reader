import type { Annotation } from '@/data/schema'

export type AnnotationFilter = 'all' | 'highlights' | 'notes' | 'bookmarks'

const typeOrder = { bookmark: 0, highlight: 1, note: 2 } as const

/** Ordem do livro: página, depois a posição dentro dela. */
export function compareAnnotations(a: Annotation, b: Annotation): number {
  return (
    a.page - b.page ||
    typeOrder[a.type] - typeOrder[b.type] ||
    (a.anchor?.start.offset ?? 0) - (b.anchor?.start.offset ?? 0) ||
    (a.point?.y ?? 0) - (b.point?.y ?? 0) ||
    a.createdAt - b.createdAt
  )
}

export function matchesFilter(annotation: Annotation, filter: AnnotationFilter): boolean {
  if (filter === 'highlights') return annotation.type === 'highlight'
  if (filter === 'bookmarks') return annotation.type === 'bookmark'
  // Um destaque com nota aparece nos dois filtros.
  if (filter === 'notes') return annotation.type === 'note' || annotation.note.trim() !== ''
  return true
}

/** Anotações por página. Um destaque que atravessa páginas entra em todas elas. */
export function groupByPage(annotations: readonly Annotation[]): Map<number, Annotation[]> {
  const pages = new Map<number, Annotation[]>()
  for (const annotation of annotations) {
    const last = annotation.anchor?.end.page ?? annotation.page
    for (let page = annotation.page; page <= last; page++) {
      const list = pages.get(page)
      if (list) list.push(annotation)
      else pages.set(page, [annotation])
    }
  }
  return pages
}

/** Trecho para leitura corrida: desfaz as quebras de linha da página impressa. */
export const readableQuote = (quote: string) =>
  quote
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
