import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useCallback, useEffect, useState } from 'react'
import { marginsForPage, NO_MARGINS } from '@/core/pdf/margins'
import { measureBookMargins } from '@/core/pdf/render'
import { db } from '@/data/db'
import type { Margins } from '@/data/schema'

/** Corte de margens: um padrão para o livro, relaxado nas páginas que precisam. */
export function useCrop(
  bookId: string,
  doc: PDFDocumentProxy,
  saved: Margins | null,
  enabled: boolean,
) {
  const [common, setCommon] = useState(saved)
  const [own, setOwn] = useState<ReadonlyMap<number, Margins | null>>(new Map())

  useEffect(() => {
    if (!enabled || common) return
    const controller = new AbortController()
    measureBookMargins(doc, controller.signal).then(
      (margins) => {
        setCommon(margins)
        void db.layouts.update(bookId, { margins })
      },
      () => {},
    )
    return () => controller.abort()
  }, [enabled, common, doc, bookId])

  const onMargins = useCallback((page: number, margins: Margins | null) => {
    setOwn((old) => (old.has(page) ? old : new Map(old).set(page, margins)))
  }, [])

  const marginsFor = useCallback(
    (page: number) => (enabled && common ? marginsForPage(common, own.get(page)) : NO_MARGINS),
    [enabled, common, own],
  )

  return {
    marginsFor,
    onMargins: enabled ? onMargins : undefined,
    isMeasuring: enabled && !common,
  }
}
