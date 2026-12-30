import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useRef } from 'react'
import { secondsPerPage } from '@/core/reader/pace'
import { ReadingClock } from '@/core/reader/session'
import { listSessions, saveSession } from '@/data/sessions'

const SAVE_EVERY = 60_000
/** Abrir e fechar um livro não é uma sessão de leitura. */
const MIN_SECONDS = 10
const SIGNALS = ['pointerdown', 'pointermove', 'touchmove', 'keydown', 'wheel'] as const

/** Conta e grava o tempo de leitura deste livro. Devolve o aviso de troca de página. */
export function useReadingTime(bookId: string): (from: number, to: number) => void {
  const clock = useRef(new ReadingClock())
  const sessionId = useRef('')

  const save = useCallback(async () => {
    const stretch = clock.current.read(Date.now())
    if (stretch.activeSeconds >= MIN_SECONDS) await saveSession(sessionId.current, bookId, stretch)
  }, [bookId])

  const signal = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    const now = Date.now()
    // Pausa longa ou virada do dia: guarda a sessão que acabou antes de abrir outra.
    if (sessionId.current && clock.current.isOver(now)) void save()
    if (clock.current.signal(now)) sessionId.current = crypto.randomUUID()
  }, [save])

  useEffect(() => {
    const leave = () => {
      clock.current.pause(Date.now())
      void save()
    }
    const onVisibility = () => (document.visibilityState === 'visible' ? signal() : leave())
    signal()
    const timer = setInterval(() => void save(), SAVE_EVERY)
    for (const type of SIGNALS) window.addEventListener(type, signal, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', leave)
    return () => {
      leave()
      clearInterval(timer)
      for (const type of SIGNALS) window.removeEventListener(type, signal)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', leave)
    }
  }, [save, signal])

  return useCallback(
    (from: number, to: number) => {
      signal()
      clock.current.move(from, to)
    },
    [signal],
  )
}

/** Segundos por página neste livro; sem leitura suficiente nele, nos outros. */
export function usePace(bookId: string): number | null {
  return (
    useLiveQuery(
      async () =>
        secondsPerPage(await listSessions(bookId)) ?? secondsPerPage(await listSessions()),
      [bookId],
    ) ?? null
  )
}
