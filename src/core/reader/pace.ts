import type { ReadingStretch } from './session'

/** Páginas necessárias para confiar no ritmo. */
const MIN_PAGES = 5
/** Páginas mais recentes que definem o ritmo: ele muda com o livro e com o tempo. */
const RECENT_PAGES = 150

/** Segundos por página, ou null se ainda não há leitura suficiente. */
export function secondsPerPage(sessions: readonly ReadingStretch[]): number | null {
  let seconds = 0
  let pages = 0
  for (const session of [...sessions].sort((a, b) => b.startedAt - a.startedAt)) {
    if (pages >= RECENT_PAGES) break
    if (session.pagesRead === 0) continue
    seconds += session.activeSeconds
    pages += session.pagesRead
  }
  return pages >= MIN_PAGES ? seconds / pages : null
}

/** "12 min", "3 h 20 min". */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return seconds > 0 ? 'menos de 1 min' : '0 min'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** Estimativa do que falta, arredondada: a precisão seria falsa. */
export function timeLeft(page: number, pageCount: number, pace: number): string {
  const minutes = ((pageCount - page + 1) * pace) / 60
  if (minutes < 1.5) return 'cerca de 1 min'
  const step = minutes < 10 ? 1 : minutes < 60 ? 5 : minutes < 300 ? 10 : 30
  return `cerca de ${formatDuration(Math.round(minutes / step) * step * 60)}`
}
