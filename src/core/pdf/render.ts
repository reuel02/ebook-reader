import type { PDFDocumentProxy } from 'pdfjs-dist'
import { canvasRatio } from '@/core/reader/layout'
import type { Margins } from '@/data/schema'
import { samplePages } from './document'
import { commonMargins, measureMargins } from './margins'
import { RenderQueue } from './renderQueue'

const queue = new RenderQueue()

/**
 * O Safari do iOS recusa canvas acima de ~16,7 milhões de pixels e encerra o
 * app se a soma deles passar do limite do aparelho. Ficamos bem abaixo.
 */
const isTouchDevice = () => matchMedia('(pointer: coarse)').matches
export const maxCanvasPixels = () => (isTouchDevice() ? 8_000_000 : 16_000_000)

/** Devolve a memória do canvas na hora, sem esperar o coletor de lixo. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0
  canvas.height = 0
}

export interface RenderOptions {
  cssWidth: number
  pixelRatio?: number
  maxPixels?: number
  priority: number
  signal: AbortSignal
}

/** Desenha a página inteira num canvas novo, com `cssWidth` de largura. */
export function renderPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  { cssWidth, pixelRatio, maxPixels, priority, signal }: RenderOptions,
): Promise<HTMLCanvasElement> {
  return queue.add(priority, signal, async () => {
    const page = await doc.getPage(pageNumber)
    signal.throwIfAborted()
    const base = page.getViewport({ scale: 1 })
    const cssHeight = (cssWidth * base.height) / base.width
    const ratio = canvasRatio(
      cssWidth,
      cssHeight,
      pixelRatio ?? window.devicePixelRatio,
      maxPixels ?? maxCanvasPixels(),
    )
    const viewport = page.getViewport({ scale: (cssWidth / base.width) * ratio })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const task = page.render({ canvas, viewport, background: 'white' })
    const cancel = () => task.cancel()
    signal.addEventListener('abort', cancel, { once: true })
    try {
      await task.promise
      signal.throwIfAborted()
      return canvas
    } catch (error) {
      releaseCanvas(canvas)
      throw error
    } finally {
      signal.removeEventListener('abort', cancel)
    }
  })
}

export async function renderCover(doc: PDFDocumentProxy): Promise<Blob | null> {
  const canvas = await renderPage(doc, 1, {
    cssWidth: 480,
    pixelRatio: 1,
    priority: 0,
    signal: new AbortController().signal,
  })
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  releaseCanvas(canvas)
  return blob
}

const MEASURE_WIDTH = 300

/** Mede as margens de uma página já desenhada, numa cópia reduzida. */
export function marginsOfCanvas(source: HTMLCanvasElement): Margins | null {
  const canvas = document.createElement('canvas')
  canvas.width = MEASURE_WIDTH
  canvas.height = Math.max(1, Math.round((MEASURE_WIDTH * source.height) / source.width))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
  const margins = measureMargins(data, canvas.width, canvas.height)
  releaseCanvas(canvas)
  return margins
}

export async function measureBookMargins(
  doc: PDFDocumentProxy,
  signal: AbortSignal,
): Promise<Margins> {
  const samples: (Margins | null)[] = []
  for (const page of samplePages(doc.numPages, 12)) {
    try {
      const canvas = await renderPage(doc, page, {
        cssWidth: MEASURE_WIDTH,
        pixelRatio: 1,
        priority: 50,
        signal,
      })
      samples.push(marginsOfCanvas(canvas))
      releaseCanvas(canvas)
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  return commonMargins(samples)
}
