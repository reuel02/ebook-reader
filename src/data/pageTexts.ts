import type { PageStore } from '@/core/pdf/bookText'
import { EXTRACTION_VERSION } from '@/core/text/pageText'
import { db } from './db'

/** Texto das páginas de um livro, guardado neste aparelho para a busca. */
export const pageStore = (bookId: string): PageStore => ({
  load: async () =>
    (await db.pageTexts.where('bookId').equals(bookId).toArray()).filter(
      (page) => page.extractionVersion === EXTRACTION_VERSION,
    ),
  save: (pages) =>
    // Na mesma transação: o livro pode ter sido excluído em outro aparelho.
    db.transaction('rw', db.files, db.pageTexts, async () => {
      if ((await db.files.where('bookId').equals(bookId).count()) === 0) return
      await db.pageTexts.bulkPut(
        pages.map((page) => ({ ...page, bookId, extractionVersion: EXTRACTION_VERSION })),
      )
    }),
})
