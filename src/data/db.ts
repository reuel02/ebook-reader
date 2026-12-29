import { Dexie, type EntityTable, type Table } from 'dexie'
import type {
  Annotation,
  Book,
  BookCollection,
  BookCover,
  BookFile,
  BookLayout,
  Collection,
  DirtyRecord,
  MetaEntry,
  PageText,
  ReadingPosition,
  ReadingSession,
  SyncedTable,
  SyncFields,
} from './schema'

export class AppDatabase extends Dexie {
  books!: EntityTable<Book, 'id'>
  annotations!: EntityTable<Annotation, 'id'>
  positions!: EntityTable<ReadingPosition, 'id'>
  sessions!: EntityTable<ReadingSession, 'id'>
  collections!: EntityTable<Collection, 'id'>
  bookCollections!: EntityTable<BookCollection, 'id'>
  files!: EntityTable<BookFile, 'bookId'>
  covers!: EntityTable<BookCover, 'bookId'>
  layouts!: EntityTable<BookLayout, 'bookId'>
  pageTexts!: Table<PageText, [string, number, number]>
  dirty!: Table<DirtyRecord, [string, string]>
  meta!: EntityTable<MetaEntry, 'key'>

  constructor(name = 'marginalia') {
    super(name)
    this.version(1).stores({
      books: 'id, updatedAt',
      annotations: 'id, bookId, [bookId+type]',
      positions: 'id, bookId, &[bookId+deviceId]',
      sessions: 'id, bookId, startedAt',
      collections: 'id',
      bookCollections: 'id, bookId, collectionId',
      files: 'bookId',
      covers: 'bookId',
      layouts: 'bookId',
      pageTexts: '[bookId+page+extractionVersion], bookId',
      dirty: '[table+recordId]',
      meta: 'key',
    })
  }
}

export const db = new AppDatabase()

export function newSyncFields(now = Date.now()): SyncFields {
  return { createdAt: now, updatedAt: now, deletedAt: null, rev: null }
}

/**
 * Único caminho para gravar um registro sincronizável: grava e marca como
 * pendente de envio. Chame dentro de uma transação que inclua `db.dirty`.
 */
export async function saveSynced<T extends SyncFields & { id: string }>(
  table: SyncedTable,
  record: T,
  now = Date.now(),
): Promise<T> {
  const saved = { ...record, updatedAt: now }
  await db.table(table).put(saved)
  await db.dirty.put({ table, recordId: record.id, changedAt: now })
  return saved
}

let deviceIdPromise: Promise<string> | undefined

/** Identifica esta instalação do app, para guardar uma posição por aparelho. */
export function getDeviceId(): Promise<string> {
  deviceIdPromise ??= db.transaction('rw', db.meta, async () => {
    const existing = await db.meta.get('deviceId')
    if (existing) return existing.value
    const value = crypto.randomUUID()
    await db.meta.put({ key: 'deviceId', value })
    return value
  })
  return deviceIdPromise
}
