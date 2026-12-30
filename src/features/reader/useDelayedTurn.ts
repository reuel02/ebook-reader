import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'

const DURATION = 180

/**
 * Vira a página quando a animação do deslize termina. Quem desliza depressa
 * começa outro gesto antes disso: `finishTurn` completa a virada na hora, para
 * nenhum gesto se perder.
 */
export function useDelayedTurn() {
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; turn: () => void } | null>(null)

  const finishTurn = () => {
    const current = pending.current
    if (!current) return
    pending.current = null
    clearTimeout(current.timer)
    flushSync(current.turn)
  }

  const turnLater = (turn: () => void) => {
    const isInstant = matchMedia('(prefers-reduced-motion: reduce)').matches
    pending.current = { turn, timer: setTimeout(finishTurn, isInstant ? 0 : DURATION) }
  }

  useEffect(
    () => () => {
      clearTimeout(pending.current?.timer)
      pending.current = null
    },
    [],
  )

  return { turnLater, finishTurn }
}
