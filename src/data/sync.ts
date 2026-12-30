import { clearBookAssets } from './books'
import { db } from './db'
import { isSameRow, mergeRows } from './merge'
import { SYNCED_TABLES, type Row } from './records'
import type { SyncedTable } from './schema'

/** Lado local da sincronização. Não conhece a rede: quem envia e recebe é `src/cloud`. */

export interface RemoteChange {
  table: SyncedTable
  row: Row
}

export interface LocalChange extends RemoteChange {
  /** Revisão que este aparelho conhecia; null se o registro nunca foi enviado. */
  baseRev: number | null
}

const CURSOR = 'syncCursor'
const USER = 'syncUser'

const synced = () => SYNCED_TABLES.map((name) => db.table<Row, string>(name))
const everything = () => [
  ...synced(),
  db.dirty,
  db.meta,
  db.files,
  db.covers,
  db.layouts,
  db.pageTexts,
]

export const getCursor = async () => Number((await db.meta.get(CURSOR))?.value ?? 0)

/** Grava o que veio da nuvem, juntando com o que mudou aqui e ainda não foi enviado. */
export async function applyRemote(changes: RemoteChange[], cursor?: number): Promise<void> {
  await db.transaction('rw', everything(), async () => {
    for (const change of changes) await applyOne(change)
    if (cursor !== undefined) await db.meta.put({ key: CURSOR, value: String(cursor) })
  })
}

async function applyOne({ table, row }: RemoteChange): Promise<void> {
  const store = db.table<Row, string>(table)
  const local = await store.get(row.id)
  if (local && local.rev !== null && local.rev >= row.rev!) return
  if (!local && table === 'positions') await dropTwinPosition(row)

  const pending = local && (await db.dirty.get([table, row.id]))
  const merged = pending
    ? { ...mergeRows(table, (pending.base as Row | undefined) ?? null, local, row), rev: row.rev }
    : row
  await store.put(merged)
  if (pending) {
    if (isSameRow(merged, row)) await db.dirty.delete([table, row.id])
    else await db.dirty.put({ ...pending, base: row })
  }
  if (table === 'books' && merged.deletedAt !== null) await clearBookAssets(row.id)
}

/** O banco só aceita uma posição por livro e aparelho; vale a que veio da nuvem. */
async function dropTwinPosition({ bookId, deviceId }: Row): Promise<void> {
  const twin = await db.positions.get({ bookId, deviceId } as { bookId: string; deviceId: string })
  if (!twin) return
  await db.positions.delete(twin.id)
  await db.dirty.delete(['positions', twin.id])
}

/** Registros à espera de envio. */
export async function pendingChanges(limit: number, skip: ReadonlySet<string>): Promise<LocalChange[]> {
  return db.transaction('r', [...synced(), db.dirty], async () => {
    const pending = await db.dirty
      .filter(({ table, recordId }) => !skip.has(`${table}/${recordId}`))
      .limit(limit)
      .toArray()
    const changes = await Promise.all(
      pending.map(async ({ table, recordId }) => {
        const row = await db.table<Row, string>(table).get(recordId)
        return row && { table, row, baseRev: row.rev }
      }),
    )
    return changes.filter((change) => change !== undefined)
  })
}

/** O servidor aceitou `sent`. Se o registro mudou durante o envio, continua pendente. */
export async function confirmSent({ table, row: sent }: LocalChange, rev: number): Promise<void> {
  await db.transaction('rw', db.table(table), db.dirty, async () => {
    const store = db.table<Row, string>(table)
    const [current, pending] = await Promise.all([
      store.get(sent.id),
      db.dirty.get([table, sent.id]),
    ])
    if (!current) return
    await store.put({ ...current, rev })
    if (!pending) return
    if (isSameRow(current, sent)) await db.dirty.delete([table, sent.id])
    else await db.dirty.put({ ...pending, base: { ...sent, rev } })
  })
}

/** O registro não existe mais na nuvem: volta a ser enviado como novo. */
export async function forgetRemote({ table, row }: LocalChange): Promise<void> {
  await db.transaction('rw', db.table(table), db.dirty, async () => {
    await db.table(table).update(row.id, { rev: null })
    await db.dirty.put({ table, recordId: row.id, changedAt: Date.now() })
  })
}

/**
 * Liga os dados deste aparelho a uma conta. Se eles já pertencem a outra, só
 * junta com `merge`, para nunca misturar sem querer.
 */
export async function linkAccount(userId: string, merge = false): Promise<'ok' | 'other-account'> {
  return db.transaction('rw', [...synced(), db.dirty, db.meta, db.cloudFiles], async () => {
    const current = await db.meta.get(USER)
    if (current?.value === userId) return 'ok'
    if (current && !merge) return 'other-account'
    // Nada daqui foi enviado para esta conta: tudo volta a ser novo.
    const now = Date.now()
    for (const table of SYNCED_TABLES) {
      const store = db.table<Row, string>(table)
      await store.toCollection().modify({ rev: null })
      const ids = await store.toCollection().primaryKeys()
      await db.dirty.bulkPut(ids.map((recordId) => ({ table, recordId, changedAt: now })))
    }
    await db.cloudFiles.clear()
    await db.meta.bulkPut([
      { key: USER, value: userId },
      { key: CURSOR, value: '0' },
    ])
    return 'ok'
  })
}
