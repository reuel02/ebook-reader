import { db, getDeviceId, newSyncFields, saveSynced } from './db'
import type { ReadingPosition } from './schema'

export type PositionInput = Pick<
  ReadingPosition,
  'mode' | 'page' | 'y' | 'textOffset' | 'extractionVersion'
>

export function mostRecent(positions: ReadingPosition[]): ReadingPosition | undefined {
  return positions.reduce<ReadingPosition | undefined>(
    (best, p) => (!best || p.updatedAt > best.updatedAt ? p : best),
    undefined,
  )
}

/** Posição deste aparelho; sem ela, a mais recente de qualquer outro. */
export async function loadPosition(bookId: string): Promise<ReadingPosition | undefined> {
  const deviceId = await getDeviceId()
  const all = await db.positions.where('bookId').equals(bookId).toArray()
  return all.find((p) => p.deviceId === deviceId) ?? mostRecent(all)
}

/** Leitura mais recente que `since` feita em outro aparelho. */
export async function findNewerElsewhere(
  bookId: string,
  since: number,
): Promise<ReadingPosition | undefined> {
  const deviceId = await getDeviceId()
  const all = await db.positions.where('bookId').equals(bookId).toArray()
  return mostRecent(all.filter((p) => p.deviceId !== deviceId && p.updatedAt > since))
}

export async function savePosition(bookId: string, input: PositionInput): Promise<void> {
  const deviceId = await getDeviceId()
  await db.transaction('rw', db.positions, db.dirty, async () => {
    const existing = await db.positions.get({ bookId, deviceId })
    await saveSynced('positions', {
      ...(existing ?? { ...newSyncFields(), id: crypto.randomUUID(), bookId, deviceId }),
      ...input,
    })
  })
}
