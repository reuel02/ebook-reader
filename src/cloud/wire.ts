import { readRow, type Row } from '@/data/records'
import type { SyncedTable } from '@/data/schema'
import type { LocalChange, RemoteChange } from '@/data/sync'

/** Tradução entre os registros do app e as linhas do banco (supabase/migrations). */

const remoteNames: Record<SyncedTable, string> = {
  books: 'books',
  annotations: 'annotations',
  positions: 'reading_positions',
  sessions: 'reading_sessions',
  collections: 'collections',
  bookCollections: 'book_collections',
}
const localNames = Object.fromEntries(
  Object.entries(remoteNames).map(([local, remote]) => [remote, local]),
) as Record<string, SyncedTable | undefined>

const toSnake = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
const toCamel = (key: string) => key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())
const renameKeys = (row: object, rename: (key: string) => string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [rename(key), value as unknown]))

export function encodeChange({ table, row, baseRev }: LocalChange) {
  const data = renameKeys(row, toSnake)
  // A revisão é dada pelo servidor.
  delete data.rev
  return { tbl: remoteNames[table], base: baseRev, data }
}

/** null se a linha for ilegível ou de uma versão mais nova do app. */
export function decodeRow(tbl: string, data: unknown): RemoteChange | null {
  const table = localNames[tbl]
  if (!table || typeof data !== 'object' || data === null) return null
  const { rev } = data as { rev?: unknown }
  if (typeof rev !== 'number') return null
  const row: Row | null = readRow(table, renameKeys(data, toCamel), rev)
  return row && { table, row }
}
