import type { Row } from './records'
import type { SyncedTable } from './schema'

/**
 * Junta duas versões do mesmo registro, mudadas em aparelhos diferentes.
 *
 * Cada campo vem de quem o mudou desde a última sincronização (`base`). Se os
 * dois mudaram o mesmo campo, vale a edição mais recente, com duas exceções:
 * notas divergentes ficam as duas, e editar prevalece sobre excluir.
 */
export function mergeRows(table: SyncedTable, base: Row | null, local: Row, remote: Row): Row {
  const [newer, older] = local.updatedAt > remote.updatedAt ? [local, remote] : [remote, local]
  const merged: Row = { ...newer }

  for (const group of fieldGroups(table, newer)) {
    const changed = (row: Row) => !base || group.some((key) => !isSame(row[key], base[key]))
    const source = changed(newer) ? newer : older
    for (const key of group) merged[key] = source[key]
  }

  if (table === 'annotations') {
    const differs = (row: Row) => !base || row.note !== base.note
    if (differs(local) && differs(remote)) {
      merged.note = joinNotes(newer.note as string, older.note as string)
    }
  }

  merged.deletedAt = mergeDeletion(table, base, newer, older)
  merged.createdAt = Math.min(local.createdAt, remote.createdAt)
  merged.updatedAt = newer.updatedAt
  return merged
}

const SYNC_KEYS = new Set(['id', 'createdAt', 'updatedAt', 'deletedAt', 'rev'])
const contentKeys = (row: Row) => Object.keys(row).filter((key) => !SYNC_KEYS.has(key))

/** Campos que só fazem sentido juntos vêm sempre da mesma versão. */
function fieldGroups(table: SyncedTable, row: Row): string[][] {
  const keys = contentKeys(row)
  if (table === 'positions' || table === 'sessions') return [keys]
  if (table !== 'books') return keys.map((key) => [key])
  return [
    ['status', 'finishedAt'],
    ...keys.filter((key) => key !== 'status' && key !== 'finishedAt').map((key) => [key]),
  ]
}

function mergeDeletion(table: SyncedTable, base: Row | null, newer: Row, older: Row) {
  const deleted = [newer, older].find((row) => row.deletedAt !== null)
  const kept = [newer, older].find((row) => row.deletedAt === null)
  if (!deleted || !kept) return newer.deletedAt
  if (!base) return null
  // Uma das versões trouxe de volta o que já estava excluído.
  if (base.deletedAt !== null) return null
  // O status do livro muda sozinho, só de abrir: não é motivo para desfazer a exclusão.
  const edits = table === 'books' ? ['title', 'author'] : contentKeys(kept)
  const wasEdited = edits.some((key) => !isSame(kept[key], base[key]))
  return wasEdited ? null : deleted.deletedAt
}

function joinNotes(newer: string, older: string): string {
  if (newer.includes(older.trim())) return newer
  if (older.includes(newer.trim())) return older
  return `${newer}\n\n[Outra versão desta nota]\n${older}`
}

/** Compara conteúdos sem ligar para a ordem dos campos, que o banco não preserva. */
export function isSame(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => isSame((a as Row)[key], (b as Row)[key]))
  )
}

/** Mesmo registro, sem contar a revisão do servidor. */
export const isSameRow = (a: Row, b: Row) => isSame({ ...a, rev: null }, { ...b, rev: null })
