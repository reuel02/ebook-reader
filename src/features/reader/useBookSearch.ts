import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { BookText, type Match } from '@/core/pdf/bookText'
import { foldQuery } from '@/core/text/search'
import { pageStore } from '@/data/pageTexts'

export const MIN_QUERY = 2
export const MAX_RESULTS = 500
const TYPING_DELAY = 250

export interface BookSearch {
  text: BookText
  query: string
  setQuery: (query: string) => void
  matches: readonly Match[]
  /** Parte do livro já percorrida, de 0 a 1; null sem busca. */
  progress: number | null
  /** Parou antes do fim, porque há resultados demais. */
  isCut: boolean
}

interface Found {
  /** Busca a que estes resultados respondem. */
  wanted: string
  matches: Match[]
  progress: number
  isCut: boolean
}

/** Busca no livro. Fica no leitor para continuar valendo com o painel fechado. */
export function useBookSearch(
  bookId: string,
  doc: PDFDocumentProxy,
  pageCount: number,
): BookSearch {
  const text = useMemo(
    () => new BookText(doc, pageCount, pageStore(bookId)),
    [bookId, doc, pageCount],
  )
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found | null>(null)
  const folded = foldQuery(query)
  const wanted = folded.length >= MIN_QUERY ? folded : ''

  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    const run = async () => {
      let matches: Match[] = []
      let shown = performance.now()
      for await (const step of text.search(wanted)) {
        if (cancelled) return
        matches = [...matches, ...step.matches]
        const isCut = matches.length >= MAX_RESULTS
        const isDone = isCut || step.upTo === pageCount
        // Mostra os resultados aos poucos, sem redesenhar a lista a cada página.
        if (isDone || performance.now() - shown > 200) {
          shown = performance.now()
          setFound({
            wanted,
            matches: matches.slice(0, MAX_RESULTS),
            progress: isDone ? 1 : step.upTo / pageCount,
            isCut,
          })
          await new Promise((resolve) => setTimeout(resolve))
        }
        if (isDone) return
      }
    }
    const timer = setTimeout(() => void run().catch(() => {}), TYPING_DELAY)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [text, wanted, pageCount])

  const current = found?.wanted === wanted ? found : null
  return {
    text,
    query,
    setQuery: useCallback((next: string) => setQuery(next), []),
    matches: (wanted && current?.matches) || NO_MATCHES,
    progress: wanted ? (current?.progress ?? 0) : null,
    isCut: current?.isCut ?? false,
  }
}

const NO_MATCHES: Match[] = []
