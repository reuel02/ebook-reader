import { db } from './db'
import type { SyncedTable, SyncFields } from './schema'

const FORMAT = 1
const TABLES: SyncedTable[] = [
  'books',
  'annotations',
  'positions',
  'sessions',
  'collections',
  'bookCollections',
]

type Row = SyncFields & { id: string } & Record<string, unknown>

interface BackupFile {
  app: 'marginalia'
  format: number
  exportedAt: string
  data: Record<SyncedTable, Row[]>
}

export async function exportBackup(now = new Date()): Promise<BackupFile> {
  return db.transaction('r', TABLES, async () => {
    const data = {} as BackupFile['data']
    for (const table of TABLES) data[table] = (await db.table(table).toArray()) as Row[]
    return { app: 'marginalia', format: FORMAT, exportedAt: now.toISOString(), data }
  })
}

export class BackupError extends Error {}

export interface ImportSummary {
  /** Registros novos, atualizados ou recuperados. */
  changed: number
  books: number
  annotations: number
  /** Registros ilegíveis, deixados de fora. */
  skipped: number
}

/**
 * Junta um backup aos dados atuais sem apagar nada: em cada registro vale a
 * versão mais recente. O que foi excluído aqui e existe no backup volta, menos
 * os livros, porque o PDF deles já não está no aparelho.
 */
export async function importBackup(json: string): Promise<ImportSummary> {
  const data = parseBackup(json)
  const summary: ImportSummary = { changed: 0, books: 0, annotations: 0, skipped: 0 }
  const now = Date.now()

  await db.transaction('rw', [...TABLES, 'dirty'], async () => {
    for (const table of TABLES) {
      const rows = data[table]
      if (!Array.isArray(rows)) continue
      for (const candidate of rows as unknown[]) {
        const row = readRow(table, candidate)
        if (!row) {
          summary.skipped++
          continue
        }
        const local = (await db.table(table).get(row.id)) as Row | undefined
        const isRecovery = table !== 'books' && !!local?.deletedAt && !row.deletedAt
        if (local && !isRecovery && local.updatedAt >= row.updatedAt) continue
        if (table === 'positions' && !local) {
          // Uma posição por livro e aparelho: não pode haver duas.
          const { bookId, deviceId } = row
          if ((await db.positions.where({ bookId, deviceId }).count()) > 0) continue
        }
        await db.table(table).put({
          ...row,
          rev: local?.rev ?? null,
          // A recuperação precisa ser mais nova que a exclusão para valer nos outros aparelhos.
          updatedAt: isRecovery ? now : row.updatedAt,
        })
        await db.dirty.put({ table, recordId: row.id, changedAt: now })
        summary.changed++
        if (table === 'books' && !row.deletedAt) summary.books++
        if (table === 'annotations' && !row.deletedAt) summary.annotations++
      }
    }
  })
  return summary
}

function parseBackup(json: string): Record<string, unknown> {
  let file: Partial<BackupFile> | null
  try {
    file = JSON.parse(json) as Partial<BackupFile> | null
  } catch {
    throw new BackupError('Este arquivo não é um backup do Marginália.')
  }
  if (file?.app !== 'marginalia' || typeof file.data !== 'object' || file.data === null) {
    throw new BackupError('Este arquivo não é um backup do Marginália.')
  }
  if (typeof file.format !== 'number' || file.format > FORMAT) {
    throw new BackupError('Este backup é de uma versão mais nova. Atualize o app e tente de novo.')
  }
  return file.data
}

// ---------- Conferência dos registros ----------

type Check = (value: unknown) => boolean

const text: Check = (v) => typeof v === 'string'
const id: Check = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64
const number: Check = (v) => typeof v === 'number' && Number.isFinite(v)
const page: Check = (v) => Number.isInteger(v) && (v as number) >= 1
const optional =
  (check: Check): Check =>
  (v) =>
    v === null || check(v)
const oneOf =
  (...values: string[]): Check =>
  (v) =>
    values.includes(v as string)
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === 'object' &&
    v !== null &&
    Object.entries(fields).every(([key, check]) => check((v as Record<string, unknown>)[key]))

const syncFields = {
  id,
  createdAt: number,
  updatedAt: number,
  deletedAt: optional(number),
}
const textPoint = shape({ page, offset: number })

const fields: Record<SyncedTable, Record<string, Check>> = {
  books: {
    sha256: (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v),
    fileName: text,
    fileSize: number,
    title: text,
    author: text,
    pageCount: page,
    status: oneOf('unread', 'reading', 'finished'),
    finishedAt: optional(number),
  },
  annotations: {
    bookId: id,
    type: oneOf('highlight', 'note', 'bookmark'),
    page,
    color: optional(oneOf('yellow', 'green', 'blue', 'pink')),
    note: text,
    anchor: optional(
      shape({
        start: textPoint,
        end: textPoint,
        quote: text,
        before: text,
        after: text,
        extractionVersion: number,
      }),
    ),
    point: optional(shape({ x: number, y: number })),
  },
  positions: {
    bookId: id,
    deviceId: id,
    mode: oneOf('page', 'text'),
    page,
    y: number,
    textOffset: optional(number),
    extractionVersion: number,
  },
  sessions: {
    bookId: id,
    deviceId: id,
    startedAt: number,
    activeSeconds: number,
    pagesRead: number,
  },
  collections: { name: text },
  bookCollections: { bookId: id, collectionId: id },
}

/** Aceita só os campos conhecidos e com o tipo certo. */
function readRow(table: SyncedTable, candidate: unknown): Row | null {
  const checks = { ...syncFields, ...fields[table] }
  if (!shape(checks)(candidate)) return null
  const source = candidate as Row
  const row = Object.fromEntries(Object.keys(checks).map((key) => [key, source[key]]))
  return { ...row, rev: null } as Row
}
