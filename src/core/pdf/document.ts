import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { loadPdfJs } from './pdfjs'

export type PdfErrorCode = 'password' | 'corrupt'

export class PdfError extends Error {
  readonly code: PdfErrorCode

  constructor(code: PdfErrorCode, cause?: unknown) {
    super(code, { cause })
    this.name = 'PdfError'
    this.code = code
  }
}

export interface OpenPdf {
  doc: PDFDocumentProxy
  close: () => Promise<void>
}

const CHUNK_SIZE = 256 * 1024

/**
 * Abre um PDF lendo só os pedaços necessários do Blob, sem carregar o arquivo
 * inteiro na memória.
 */
export async function openPdf(blob: Blob): Promise<OpenPdf> {
  const pdfjs = await loadPdfJs()

  class BlobTransport extends pdfjs.PDFDataRangeTransport {
    override requestDataRange(begin: number, end: number) {
      blob
        .slice(begin, end)
        .arrayBuffer()
        .then(
          (data) => this.onDataRange(begin, new Uint8Array(data)),
          () => {
            readError = new Error('Falha ao ler o arquivo guardado')
            void task.destroy()
          },
        )
    }
  }

  let readError: Error | undefined
  const task = pdfjs.getDocument({
    range: new BlobTransport(blob.size, null),
    rangeChunkSize: CHUNK_SIZE,
    disableAutoFetch: true,
    disableStream: true,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
    iccUrl: '/pdfjs/iccs/',
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  })

  try {
    const doc = await task.promise
    return { doc, close: () => task.destroy() }
  } catch (error) {
    await task.destroy()
    if (readError) throw readError
    throw toPdfError(error)
  }
}

function toPdfError(error: unknown): PdfError {
  if (error instanceof PdfError) return error
  const name = error instanceof Error ? error.name : ''
  return new PdfError(name === 'PasswordException' ? 'password' : 'corrupt', error)
}

export async function readPageSizes(
  doc: PDFDocumentProxy,
  onProgress?: (done: number) => void,
): Promise<[number, number][]> {
  const sizes: [number, number][] = []
  for (let n = 1; n <= doc.numPages; n++) {
    let page: PDFPageProxy | undefined
    try {
      page = await doc.getPage(n)
    } catch (error) {
      // Página defeituosa no meio do livro não impede a leitura do resto.
      if (n === 1) throw new PdfError('corrupt', error)
    }
    if (page) {
      const { width, height } = page.getViewport({ scale: 1 })
      sizes.push([Math.round(width * 100) / 100, Math.round(height * 100) / 100])
      page.cleanup()
    } else {
      sizes.push(sizes.at(-1)!)
    }
    if (n % 25 === 0) onProgress?.(n / doc.numPages)
  }
  return sizes
}

/** Páginas espalhadas pelo livro, para medir algo sem ler tudo. */
export function samplePages(pageCount: number, max: number): number[] {
  const count = Math.min(pageCount, max)
  const pages = Array.from({ length: count }, (_, i) =>
    Math.round(1 + ((pageCount - 1) * (i + 0.5)) / count),
  )
  return [...new Set(pages)]
}

export async function detectText(doc: PDFDocumentProxy): Promise<boolean> {
  let characters = 0
  const pages = samplePages(doc.numPages, 12)
  for (const n of pages) {
    try {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      for (const item of content.items) if ('str' in item) characters += item.str.trim().length
      page.cleanup()
    } catch {
      // Conta como página sem texto.
    }
    // Um carimbo ou número de página não faz de um livro digitalizado um livro com texto.
    if (characters > pages.length * 20) return true
  }
  // Livros minúsculos podem ter pouco texto e ainda assim ser de texto.
  return doc.numPages <= 3 && characters > 0
}
