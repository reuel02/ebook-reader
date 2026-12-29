import type { PDFDocumentProxy } from 'pdfjs-dist'
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import { loadPageContent } from '@/core/pdf/pageContent'
import { loadPdfJs } from '@/core/pdf/pdfjs'
import { marginsOfCanvas, releaseCanvas, renderPage } from '@/core/pdf/render'
import type { Frame } from '@/core/reader/layout'
import type { Margins } from '@/data/schema'
import { registerTextLayer } from './textSelection'

interface PageSurfaceProps {
  doc: PDFDocumentProxy
  page: number
  frame: Frame
  /** 0 é a página na tela; números maiores esperam a vez. */
  priority: number
  hasText: boolean
  /** Espera antes do primeiro desenho, para não desenhar páginas só de passagem. */
  delay?: number
  onMargins?: (page: number, margins: Margins | null) => void
}

const RERENDER_DELAY = 150

/** Uma página do PDF: imagem num canvas e, por cima, o texto selecionável. */
export const PageSurface = memo(function PageSurface({
  doc,
  page,
  frame,
  priority,
  hasText,
  delay = 0,
  onMargins,
}: PageSurfaceProps) {
  const canvasHost = useRef<HTMLDivElement>(null)
  const textHost = useRef<HTMLDivElement>(null)
  const current = useRef<HTMLCanvasElement | null>(null)
  const initial = useRef({ priority, delay })
  const [failed, setFailed] = useState(false)
  const { fullWidth, fullHeight, margins } = frame

  useEffect(() => {
    const controller = new AbortController()
    const wait = current.current ? RERENDER_DELAY : initial.current.delay
    const timer = setTimeout(() => {
      renderPage(doc, page, {
        cssWidth: fullWidth,
        priority: initial.current.priority,
        signal: controller.signal,
      }).then(
        (canvas) => {
          if (controller.signal.aborted || !canvasHost.current) return releaseCanvas(canvas)
          // Troca só quando a nova está pronta: a página nunca pisca em branco.
          canvasHost.current.replaceChildren(canvas)
          canvasHost.current.dataset.rendered = 'true'
          if (current.current) releaseCanvas(current.current)
          current.current = canvas
          setFailed(false)
          onMargins?.(page, marginsOfCanvas(canvas))
        },
        () => {
          if (!controller.signal.aborted) setFailed(true)
        },
      )
    }, wait)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [doc, page, fullWidth, onMargins])

  useEffect(
    () => () => {
      if (current.current) releaseCanvas(current.current)
      current.current = null
    },
    [],
  )

  useEffect(() => {
    if (!hasText) return
    const host = textHost.current!
    const container = document.createElement('div')
    container.className = 'textLayer'
    let cancelled = false
    let cleanup: (() => void) | undefined

    void (async () => {
      const [pdfjs, { content }, proxy] = await Promise.all([
        loadPdfJs(),
        loadPageContent(doc, page),
        doc.getPage(page),
      ])
      if (cancelled) return
      // O zoom muda só --frame-scale: o texto acompanha sem ser refeito.
      container.style.setProperty(
        '--total-scale-factor',
        `calc(var(--frame-scale) * ${proxy.userUnit})`,
      )
      const layer = new pdfjs.TextLayer({
        textContentSource: content,
        container,
        viewport: proxy.getViewport({ scale: 1 }),
      })
      cleanup = () => layer.cancel()
      await layer.render()
      if (cancelled) return
      host.replaceChildren(container)
      cleanup = registerTextLayer(container)
    })().catch(() => {
      // Sem camada de texto a página continua legível; só não dá para selecionar.
    })

    return () => {
      cancelled = true
      cleanup?.()
      container.remove()
    }
  }, [doc, page, hasText])

  return (
    <div
      className="page-frame shrink-0"
      data-page={page}
      role="group"
      aria-label={`Página ${page}`}
      style={{ width: frame.width, height: frame.height }}
    >
      <div
        className="absolute"
        style={{
          width: fullWidth,
          height: fullHeight,
          left: -margins.left * fullWidth,
          top: -margins.top * fullHeight,
        }}
      >
        <div ref={canvasHost} className="page-canvas absolute inset-0" />
        <div
          ref={textHost}
          className="absolute inset-0"
          style={{ '--frame-scale': frame.scale } as CSSProperties}
        />
      </div>
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-muted">
          Não foi possível mostrar esta página. O arquivo pode estar danificado neste ponto.
        </p>
      )}
    </div>
  )
})
