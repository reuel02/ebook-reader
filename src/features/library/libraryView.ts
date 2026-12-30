import { percentRead } from '@/core/reader/progress'
import { mostRecent } from '@/data/positions'
import type { Book, BookStatus, ReadingPosition } from '@/data/schema'

export interface LibraryBook {
  book: Book
  /** null enquanto o livro nunca foi aberto. */
  percent: number | null
  page: number
  lastActivity: number
  isDownloaded: boolean
}

export type SortOrder = 'recent' | 'title' | 'progress'

export function buildLibrary(
  books: Book[],
  positions: ReadingPosition[],
  fileIds: string[],
): LibraryBook[] {
  const byBook = new Map<string, ReadingPosition[]>()
  for (const position of positions) {
    const list = byBook.get(position.bookId)
    if (list) list.push(position)
    else byBook.set(position.bookId, [position])
  }
  const downloaded = new Set(fileIds)
  return books
    .filter((book) => !book.deletedAt)
    .map((book) => {
      const position = mostRecent(byBook.get(book.id) ?? [])
      return {
        book,
        percent: position ? percentRead(position.page, book.pageCount) : null,
        page: position?.page ?? 1,
        lastActivity: Math.max(position?.updatedAt ?? 0, book.createdAt),
        isDownloaded: downloaded.has(book.id),
      }
    })
}

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function filterAndSort(
  books: LibraryBook[],
  {
    query,
    status,
    sort,
    only,
  }: {
    query: string
    status: BookStatus | 'all'
    sort: SortOrder
    /** Livros da coleção escolhida; sem ela, valem todos. */
    only?: ReadonlySet<string>
  },
): LibraryBook[] {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  const byTitle = (a: LibraryBook, b: LibraryBook) =>
    a.book.title.localeCompare(b.book.title, 'pt-BR', { numeric: true, sensitivity: 'base' })
  const compare: Record<SortOrder, (a: LibraryBook, b: LibraryBook) => number> = {
    recent: (a, b) => b.lastActivity - a.lastActivity,
    title: byTitle,
    progress: (a, b) => (b.percent ?? -1) - (a.percent ?? -1) || byTitle(a, b),
  }
  return books
    .filter(({ book }) => {
      if (only && !only.has(book.id)) return false
      if (status !== 'all' && book.status !== status) return false
      const text = normalize(`${book.title} ${book.author}`)
      return words.every((word) => text.includes(word))
    })
    .sort(compare[sort])
}

/** O livro em andamento lido por último. */
export function bookToContinue(books: LibraryBook[]): LibraryBook | undefined {
  return books
    .filter((b) => b.book.status === 'reading' && b.percent !== null)
    .sort((a, b) => b.lastActivity - a.lastActivity)[0]
}
