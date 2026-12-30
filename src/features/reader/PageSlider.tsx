import { useEffect, useRef, useState } from 'react'
import { timeLeft } from '@/core/reader/pace'
import { percentRead } from '@/core/reader/progress'

interface PageSliderProps {
  page: number
  pageCount: number
  /** Segundos por página; null enquanto não dá para estimar. */
  pace: number | null
  /** Nome do capítulo de uma página, se o PDF tiver sumário. */
  chapterOf: (page: number) => string | undefined
  onJump: (page: number) => void
}

/** Arrastar só mostra o destino; a página muda quando a pessoa solta. */
export function PageSlider({ page, pageCount, pace, chapterOf, onJump }: PageSliderProps) {
  const [preview, setPreview] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const shown = preview ?? page

  useEffect(() => {
    // O evento "change" nativo dispara só ao soltar; o onChange do React, a cada passo.
    const element = input.current!
    const commit = () => {
      setPreview(null)
      onJump(Number(element.value))
    }
    element.addEventListener('change', commit)
    return () => element.removeEventListener('change', commit)
  }, [onJump])

  return (
    <div className="px-4 pt-3">
      <p className="flex justify-between gap-4 text-sm text-muted">
        <span className="truncate">{chapterOf(shown) ?? ''}</span>
        <span className="shrink-0 tabular-nums">
          {shown} de {pageCount}, {percentRead(shown, pageCount)}%
        </span>
      </p>
      {pace !== null && (
        <p className="text-right text-sm text-muted">
          Tempo restante: {timeLeft(shown, pageCount, pace)}
        </p>
      )}
      <input
        ref={input}
        type="range"
        aria-label="Navegar pelo livro"
        aria-valuetext={`Página ${shown} de ${pageCount}`}
        className="h-11 w-full accent-accent"
        min={1}
        max={pageCount}
        value={shown}
        disabled={pageCount === 1}
        onChange={(e) => setPreview(Number(e.target.value))}
      />
    </div>
  )
}
