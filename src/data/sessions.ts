import type { ReadingStretch } from '@/core/reader/session'
import { db, getDeviceId, newSyncFields, saveSynced } from './db'
import type { ReadingSession } from './schema'

/** Grava ou atualiza uma sessão de leitura. */
export async function saveSession(
  id: string,
  bookId: string,
  stretch: ReadingStretch,
): Promise<void> {
  const deviceId = await getDeviceId()
  await db.transaction('rw', db.sessions, db.dirty, async () => {
    const existing = await db.sessions.get(id)
    if (
      existing?.activeSeconds === stretch.activeSeconds &&
      existing.pagesRead === stretch.pagesRead
    ) {
      return
    }
    await saveSynced<ReadingSession>('sessions', {
      ...(existing ?? { ...newSyncFields(), id, bookId, deviceId }),
      ...stretch,
    })
  })
}

export const listSessions = async (bookId?: string): Promise<ReadingSession[]> => {
  const all = bookId ? db.sessions.where('bookId').equals(bookId) : db.sessions
  return (await all.toArray()).filter((session) => session.deletedAt === null)
}
