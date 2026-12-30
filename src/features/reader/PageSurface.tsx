import type { PDFDocumentProxy } from 'pdfjs-dist'
import { StickyNote } from 'lucide-react'
import { memo, use, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { loadPageContent } from '@/core/pdf/pageContent'
import { loadPdfJs } from '@/core/pdf/pdfjs'
import { marginsOfCanvas, releaseCanvas, renderPage } from '@/core/pdf/render'
import type { Frame } from '@/core/reader/layout'
import type { Annotation, Margins } from '@/data/schema'
import { FoundContext } from './foundContext'
import { paintFound, paintHighlights } from './highlights'
import { registerTextLayer, type PageTextLayer } from './textSelection'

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
  annotations?: Annotation[]
  onOpenAnnotation: (id: string) => void
}

const NO_ANNOTATIONS: Annotation[] = []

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
  annotations = NO_ANNOTATIONS,
  onOpenAnnotation,
}: PageSurfaceProps) {
  const canvasHost = useRef<HTMLDivElement>(null)
  const textHost = useRef<HTMLDivElement>(null)
  const highlightHost = useRef<HTMLDivElement>(null)
  const foundHost = useRef<HTMLDivElement>(null)
  const found = use(FoundContext)
  const foundRange = found?.page === page ? found.range : undefined
  const [textLayer, setTextLayer] = useState<PageTextLayer | null>(null)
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
      const [pdfjs, { content, index }, proxy] = await Promise.all([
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
      const pageLayer = { page, text: index.text, runs: layer.textDivs, starts: index.starts }
      cleanup = registerTextLayer(container, pageLayer)
      setTextLayer(pageLayer)
    })().catch(() => {
      // Sem camada de texto a página continua legível; só não dá para selecionar.
    })

    return () => {
      cancelled = true
      cleanup?.()
      container.remove()
    }
  }, [doc, page, hasText])

  // As medidas são relativas à página, então o zoom não exige pintar de novo.
  useLayoutEffect(() => {
    if (textLayer) paintHighlights(highlightHost.current!, textHost.current!, textLayer, annotations)
  }, [textLayer, annotations])

  useLayoutEffect(() => {
    if (textLayer) paintFound(foundHost.current!, textHost.current!, textLayer, foundRange)
  }, [textLayer, foundRange])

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
        data-page-full
      >
        <div ref={canvasHost} className="page-canvas absolute inset-0" />
        <div ref={highlightHost} className="highlights absolute inset-0" />
        <div ref={foundHost} className="pointer-events-none absolute inset-0" />
        <div
          ref={textHost}
          className="absolute inset-0"
          style={{ '--frame-scale': frame.scale } as CSSProperties}
        />
      </div>
      {annotations.map(({ id, type, point, note }) => {
        if (type !== 'note' || !point) return null
        // Mantém o botão inteiro à vista, mesmo com margens cortadas.
        const keepInside = (value: number, size: number) => Math.min(size - 22, Math.max(22, value))
        return (
          <button
            key={id}
            type="button"
            aria-label={`Nota: ${note || 'vazia'}`}
            className="absolute z-10 flex size-11 -translate-1/2 items-center justify-center"
            style={{
              left: keepInside((point.x - margins.left) * fullWidth, frame.width),
              top: keepInside((point.y - margins.top) * fullHeight, frame.height),
            }}
            onClick={() => onOpenAnnotation(id)}
          >
            <span className="flex size-8 items-center justify-center rounded-md bg-accent text-on-accent shadow-md">
              <StickyNote aria-hidden className="size-5" />
            </span>
          </button>
        )
      })}
      {failed && (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-muted">
          Não foi possível mostrar esta página. O arquivo pode estar danificado neste ponto.
        </p>
      )}
    </div>
  )
})
