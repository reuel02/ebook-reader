import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useCallback, useEffect, useRef } from 'react'
import { textOffsetAt } from '@/core/pdf/pageContent'
import { EXTRACTION_VERSION } from '@/core/text/pageText'
import { savePosition } from '@/data/positions'
import type { ReaderMode } from '@/data/schema'
import type { ReadingPoint } from './viewTypes'

const DELAY = 300

/** Grava a posição pouco depois de cada movimento e na hora em que o app sai da tela. */
export function usePositionSaver(
  bookId: string,
  doc: PDFDocumentProxy,
  hasText: boolean,
  mode: ReaderMode,
) {
  const currentMode = useRef(mode)
  const pending = useRef<ReadingPoint | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const flush = useCallback(
    async (isLeaving: boolean) => {
      clearTimeout(timer.current)
      const point = pending.current
      if (!point) return
      pending.current = null
      // Ao sair não há tempo de extrair texto: página e altura já bastam para voltar.
      const textOffset =
        point.offset ??
        (!hasText || isLeaving
          ? null
          : await textOffsetAt(doc, point.page, point.y).catch(() => null))
      // Se a pessoa já andou enquanto o texto era lido, a gravação mais nova vence.
      if (pending.current && !isLeaving) return
      await savePosition(bookId, {
        mode: currentMode.current,
        page: point.page,
        y: point.y,
        textOffset,
        extractionVersion: EXTRACTION_VERSION,
      })
    },
    [bookId, doc, hasText],
  )

  useEffect(() => {
    currentMode.current = mode
  }, [mode])

  useEffect(() => {
    const onLeave = () => {
      if (document.visibilityState === 'hidden') void flush(true)
    }
    const onPageHide = () => void flush(true)
    document.addEventListener('visibilitychange', onLeave)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onLeave)
      window.removeEventListener('pagehide', onPageHide)
      void flush(true)
    }
  }, [flush])

  return useCallback(
    (point: ReadingPoint) => {
      pending.current = point
      clearTimeout(timer.current)
      timer.current = setTimeout(() => void flush(false), DELAY)
    },
    [flush],
  )
}
