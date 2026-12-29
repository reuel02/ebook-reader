import { beforeEach, describe, expect, it, vi } from 'vitest'
import { addBook, deleteBook, findDuplicate, updateBook, type NewBook } from '@/data/books'
import { db } from '@/data/db'
import { loadPosition, savePosition } from '@/data/positions'
import {
  bookToContinue,
  buildLibrary,
  filterAndSort,
  type LibraryBook,
} from '@/features/library/libraryView'

const input = (sha: string, title = 'Dom Casmurro'): NewBook => ({
  sha256: sha.repeat(32),
  fileName: `${title}.pdf`,
  title,
  author: 'Machado de Assis',
  pageCount: 200,
  file: new Blob(['pdf']),
  cover: null,
  pageSizes: [[400, 600]],
  hasText: true,
})

const at = (page: number, y = 0) => ({
  mode: 'page' as const,
  page,
  y,
  textOffset: null,
  extractionVersion: 1,
})

beforeEach(async () => {
  await Promise.all(db.tables.filter((t) => t.name !== 'meta').map((t) => t.clear()))
})

describe('livros', () => {
  it('reconhece o mesmo arquivo', async () => {
    const { book } = await addBook(input('ab'))
    expect((await findDuplicate('ab'.repeat(32)))?.id).toBe(book.id)
    expect(await findDuplicate('cd'.repeat(32))).toBeUndefined()
  })

  it('exclui sem perder o registro e volta com título e posição', async () => {
    const { book } = await addBook(input('ab'))
    await updateBook(book.id, { title: 'Meu título' })
    await savePosition(book.id, at(42, 0.3))
    await deleteBook(book.id)

    expect((await db.books.get(book.id))?.deletedAt).toBeTypeOf('number')
    expect(await db.files.count()).toBe(0)
    expect(await findDuplicate(book.sha256)).toBeUndefined()

    const again = await addBook(input('ab'))
    expect(again.restored).toBe(true)
    expect(again.book).toMatchObject({ id: book.id, title: 'Meu título', deletedAt: null })
    expect(await loadPosition(book.id)).toMatchObject({ page: 42, y: 0.3 })
  })

  it('marca toda alteração como pendente de envio', async () => {
    const { book } = await addBook(input('ab'))
    await savePosition(book.id, at(2))
    await savePosition(book.id, at(3))
    const position = await loadPosition(book.id)
    const dirty = await db.dirty.toArray()
    expect(dirty.map((d) => [d.table, d.recordId])).toEqual([
      ['books', book.id],
      ['positions', position!.id],
    ])
  })

  it('guarda a data de conclusão só enquanto está concluído', async () => {
    const { book } = await addBook(input('ab'))
    await updateBook(book.id, { status: 'finished' })
    expect((await db.books.get(book.id))?.finishedAt).toBeTypeOf('number')
    await updateBook(book.id, { status: 'reading' })
    expect((await db.books.get(book.id))?.finishedAt).toBeNull()
  })
})

describe('posição', () => {
  it('mantém uma por aparelho e prefere a deste', async () => {
    const { book } = await addBook(input('ab'))
    await savePosition(book.id, at(10))
    const mine = (await loadPosition(book.id))!
    await db.positions.put({
      ...mine,
      id: crypto.randomUUID(),
      deviceId: 'outro',
      page: 90,
      updatedAt: mine.updatedAt + 1000,
    })
    expect((await loadPosition(book.id))?.page).toBe(10)
    await db.positions.delete(mine.id)
    expect((await loadPosition(book.id))?.page).toBe(90)
  })
})

describe('biblioteca', () => {
  const library = async (): Promise<LibraryBook[]> =>
    buildLibrary(
      await db.books.toArray(),
      await db.positions.toArray(),
      await db.files.toCollection().primaryKeys(),
    )

  it('busca sem acento, filtra e ordena', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 })
    await addBook(input('aa', 'Vidas secas'))
    vi.setSystemTime(2000)
    const b = await addBook(input('bb', 'Água viva'))
    vi.setSystemTime(3000)
    await addBook(input('cc', 'O cortiço'))
    vi.setSystemTime(4000)
    await savePosition(b.book.id, at(101))
    await updateBook(b.book.id, { status: 'reading' })
    vi.useRealTimers()

    const books = await library()
    const titles = (query: string, status: 'all' | 'reading', sort: 'recent' | 'title') =>
      filterAndSort(books, { query, status, sort }).map((x) => x.book.title)

    expect(titles('', 'all', 'recent')).toEqual(['Água viva', 'O cortiço', 'Vidas secas'])
    expect(titles('', 'all', 'title')).toEqual(['Água viva', 'O cortiço', 'Vidas secas'])
    expect(titles('agua', 'all', 'title')).toEqual(['Água viva'])
    expect(titles('machado cortico', 'all', 'title')).toEqual(['O cortiço'])
    expect(titles('', 'reading', 'title')).toEqual(['Água viva'])
    expect(bookToContinue(books)).toMatchObject({ percent: 50, page: 101 })
  })
})
