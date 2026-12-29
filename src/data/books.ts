import { bookIdFromHash } from '@/core/ids'
import { db, newSyncFields, saveSynced } from './db'
import type { Book, BookStatus } from './schema'

export interface NewBook {
  sha256: string
  fileName: string
  title: string
  author: string
  pageCount: number
  file: Blob
  cover: Blob | null
  pageSizes: [number, number][]
  hasText: boolean
}

/** Livro já presente e legível neste aparelho com o mesmo conteúdo, se houver. */
export async function findDuplicate(sha256: string): Promise<Book | undefined> {
  const id = bookIdFromHash(sha256)
  const [book, files] = await Promise.all([
    db.books.get(id),
    db.files.where('bookId').equals(id).count(),
  ])
  return book && !book.deletedAt && files > 0 ? book : undefined
}

/**
 * Grava o livro e o arquivo. Se ele já existiu e foi excluído, volta com o
 * título, o progresso e as anotações que tinha.
 */
export async function addBook(input: NewBook): Promise<{ book: Book; restored: boolean }> {
  const id = bookIdFromHash(input.sha256)
  return db.transaction(
    'rw',
    [db.books, db.files, db.covers, db.layouts, db.dirty],
    async () => {
      const existing = await db.books.get(id)
      const book = await saveSynced<Book>(
        'books',
        existing
          ? { ...existing, deletedAt: null }
          : {
              ...newSyncFields(),
              id,
              sha256: input.sha256,
              fileName: input.fileName,
              fileSize: input.file.size,
              title: input.title,
              author: input.author,
              pageCount: input.pageCount,
              status: 'unread',
              finishedAt: null,
            },
      )
      await db.files.put({ bookId: id, blob: input.file })
      if (input.cover) await db.covers.put({ bookId: id, blob: input.cover })
      await db.layouts.put({
        bookId: id,
        pageSizes: input.pageSizes,
        hasText: input.hasText,
        margins: null,
      })
      return { book, restored: existing !== undefined }
    },
  )
}

export async function updateBook(
  id: string,
  changes: Partial<Pick<Book, 'title' | 'author' | 'status'>>,
): Promise<void> {
  await db.transaction('rw', db.books, db.dirty, async () => {
    const book = await db.books.get(id)
    if (!book) return
    const next = { ...book, ...changes }
    if (changes.status && changes.status !== book.status) {
      next.finishedAt = changes.status === 'finished' ? Date.now() : null
    }
    await saveSynced('books', next)
  })
}

export const setStatus = (id: string, status: BookStatus) => updateBook(id, { status })

/** Tira o PDF do aparelho. Anotações e progresso ficam guardados, ocultos. */
export async function deleteBook(id: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.books, db.files, db.covers, db.layouts, db.pageTexts, db.dirty],
    async () => {
      const book = await db.books.get(id)
      if (!book) return
      await saveSynced('books', { ...book, deletedAt: Date.now() })
      await Promise.all([
        db.files.delete(id),
        db.covers.delete(id),
        db.layouts.delete(id),
        db.pageTexts.where('bookId').equals(id).delete(),
      ])
    },
  )
}
