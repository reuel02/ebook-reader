import { Dexie, type EntityTable, type Table } from 'dexie'
import type {
  Annotation,
  Book,
  BookCollection,
  BookCover,
  BookFile,
  BookLayout,
  CloudFile,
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
  cloudFiles!: EntityTable<CloudFile, 'bookId'>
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
    this.version(2).stores({ cloudFiles: 'bookId' })
  }
}

export const db = new AppDatabase()

export function newSyncFields(now = Date.now()): SyncFields {
  return { createdAt: now, updatedAt: now, deletedAt: null, rev: null }
}

/**
 * Marca um registro como pendente de envio, guardando como ele estava na última
 * sincronização. Chame antes de gravar a versão nova, na mesma transação.
 */
export async function markDirty(table: SyncedTable, recordId: string, now: number): Promise<void> {
  const pending = await db.dirty.get([table, recordId])
  let base = pending?.base
  if (!pending) {
    const previous = (await db.table(table).get(recordId)) as DirtyRecord['base'] | undefined
    if (previous && previous.rev !== null) base = previous
  }
  await db.dirty.put({ table, recordId, changedAt: now, base })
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
  await markDirty(table, record.id, now)
  await db.table(table).put(saved)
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
