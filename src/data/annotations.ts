import { db, newSyncFields, saveSynced } from './db'
import type { Annotation, HighlightColor, TextAnchor } from './schema'

const isActive = (annotation: Annotation) => annotation.deletedAt === null

export const listAnnotations = async (bookId: string): Promise<Annotation[]> =>
  (await db.annotations.where('bookId').equals(bookId).toArray()).filter(isActive)

async function create(
  bookId: string,
  fields: Partial<Annotation> & Pick<Annotation, 'type' | 'page'>,
): Promise<Annotation> {
  return db.transaction('rw', db.annotations, db.dirty, () =>
    saveSynced<Annotation>('annotations', {
      ...newSyncFields(),
      id: crypto.randomUUID(),
      bookId,
      color: null,
      note: '',
      anchor: null,
      point: null,
      ...fields,
    }),
  )
}

export const createHighlight = (bookId: string, anchor: TextAnchor, color: HighlightColor) =>
  create(bookId, { type: 'highlight', page: anchor.start.page, anchor, color })

/** Nota presa a um ponto da página, para PDFs sem texto. */
export const createLooseNote = (bookId: string, page: number, point: { x: number; y: number }) =>
  create(bookId, { type: 'note', page, point })

export async function updateAnnotation(
  id: string,
  changes: Partial<Pick<Annotation, 'color' | 'note' | 'deletedAt'>>,
): Promise<void> {
  await db.transaction('rw', db.annotations, db.dirty, async () => {
    const annotation = await db.annotations.get(id)
    if (annotation) await saveSynced('annotations', { ...annotation, ...changes })
  })
}

export const removeAnnotation = (id: string) => updateAnnotation(id, { deletedAt: Date.now() })
export const restoreAnnotation = (id: string) => updateAnnotation(id, { deletedAt: null })

export async function toggleBookmark(bookId: string, page: number): Promise<void> {
  await db.transaction('rw', db.annotations, db.dirty, async () => {
    const all = await db.annotations
      .where('[bookId+type]')
      .equals([bookId, 'bookmark'])
      .filter((b) => b.page === page)
      .toArray()
    const active = all.filter(isActive)
    if (active.length > 0) {
      const deletedAt = Date.now()
      // Pode haver mais de um, criados em aparelhos diferentes.
      for (const bookmark of active) await saveSynced('annotations', { ...bookmark, deletedAt })
    } else if (all[0]) await saveSynced('annotations', { ...all[0], deletedAt: null })
    else await create(bookId, { type: 'bookmark', page })
  })
}
