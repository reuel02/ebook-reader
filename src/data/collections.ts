import { uuidFromHash, sha256Hex } from '@/core/ids'
import { db, newSyncFields, saveSynced } from './db'
import type { BookCollection, Collection } from './schema'

export interface CollectionWithBooks extends Collection {
  bookIds: ReadonlySet<string>
}

/** Coleções em ordem alfabética, com os livros que ainda estão na biblioteca. */
export async function listCollections(): Promise<CollectionWithBooks[]> {
  const [collections, links, books] = await Promise.all([
    db.collections.toArray(),
    db.bookCollections.toArray(),
    db.books.toArray(),
  ])
  const active = new Set(books.filter((b) => !b.deletedAt).map((b) => b.id))
  return collections
    .filter((collection) => !collection.deletedAt)
    .map((collection) => ({
      ...collection,
      bookIds: new Set(
        links
          .filter((l) => !l.deletedAt && l.collectionId === collection.id && active.has(l.bookId))
          .map((l) => l.bookId),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }))
}

const sameName = (a: string, b: string) =>
  a.localeCompare(b, 'pt-BR', { sensitivity: 'accent' }) === 0

/** Cria a coleção, ou devolve a que já tem este nome. */
export async function createCollection(name: string): Promise<Collection> {
  return db.transaction('rw', db.collections, db.dirty, async () => {
    const existing = await db.collections
      .filter((c) => !c.deletedAt && sameName(c.name, name))
      .first()
    return (
      existing ??
      saveSynced<Collection>('collections', { ...newSyncFields(), id: crypto.randomUUID(), name })
    )
  })
}

export async function renameCollection(id: string, name: string): Promise<void> {
  await db.transaction('rw', db.collections, db.dirty, async () => {
    const collection = await db.collections.get(id)
    if (collection && collection.name !== name)
      await saveSynced('collections', { ...collection, name })
  })
}

/** Exclui só a coleção: os livros continuam na biblioteca. */
export async function deleteCollection(id: string): Promise<void> {
  await db.transaction('rw', db.collections, db.dirty, async () => {
    const collection = await db.collections.get(id)
    if (collection) await saveSynced('collections', { ...collection, deletedAt: Date.now() })
  })
}

/** O ID vem do par: pôr o mesmo livro na coleção em dois aparelhos dá um registro só. */
const linkId = async (bookId: string, collectionId: string) =>
  uuidFromHash(await sha256Hex(new TextEncoder().encode(`${collectionId}/${bookId}`).buffer))

export async function setInCollection(
  bookId: string,
  collectionId: string,
  isIn: boolean,
): Promise<void> {
  const id = await linkId(bookId, collectionId)
  await db.transaction('rw', db.bookCollections, db.dirty, async () => {
    const existing = await db.bookCollections.get(id)
    if (isIn === (existing !== undefined && existing.deletedAt === null)) return
    await saveSynced<BookCollection>('bookCollections', {
      ...(existing ?? { ...newSyncFields(), id, bookId, collectionId }),
      deletedAt: isIn ? null : Date.now(),
    })
  })
}
