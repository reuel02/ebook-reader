import type * as PdfJsModule from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

export type PdfJs = typeof PdfJsModule

let loading: Promise<PdfJs> | undefined

/** Carrega o PDF.js só quando necessário, para a biblioteca abrir rápido. */
export function loadPdfJs(): Promise<PdfJs> {
  loading ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    return pdfjs
  })
  return loading
}
