import type { SyncedTable, SyncFields } from './schema'

export const SYNCED_TABLES: SyncedTable[] = [
  'books',
  'annotations',
  'positions',
  'sessions',
  'collections',
  'bookCollections',
]

/** Um registro sincronizável qualquer, tratado sem conhecer a tabela. */
export type Row = SyncFields & { id: string } & Record<string, unknown>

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

/** Confere um registro vindo de fora: só os campos conhecidos e com o tipo certo. */
export function readRow(
  table: SyncedTable,
  candidate: unknown,
  rev: number | null = null,
): Row | null {
  const checks = { ...syncFields, ...fields[table] }
  if (!shape(checks)(candidate)) return null
  const source = candidate as Row
  const row = Object.fromEntries(Object.keys(checks).map((key) => [key, source[key]]))
  return { ...row, rev } as Row
}
