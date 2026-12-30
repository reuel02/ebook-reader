import { db, markDirty } from './db'
import { readRow, SYNCED_TABLES, type Row } from './records'
import type { SyncedTable } from './schema'

const FORMAT = 1

interface BackupFile {
  app: 'marginalia'
  format: number
  exportedAt: string
  data: Record<SyncedTable, Row[]>
}

export async function exportBackup(now = new Date()): Promise<BackupFile> {
  return db.transaction('r', SYNCED_TABLES, async () => {
    const data = {} as BackupFile['data']
    for (const table of SYNCED_TABLES) data[table] = (await db.table(table).toArray()) as Row[]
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

  await db.transaction('rw', [...SYNCED_TABLES, 'dirty'], async () => {
    for (const table of SYNCED_TABLES) {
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
        await markDirty(table, row.id, now)
        await db.table(table).put({
          ...row,
          rev: local?.rev ?? null,
          // A recuperação precisa ser mais nova que a exclusão para valer nos outros aparelhos.
          updatedAt: isRecovery ? now : row.updatedAt,
        })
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
