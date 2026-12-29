import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  buildScrollLayout,
  frameFor,
  frameToY,
  pageAtOffset,
  yToFrame,
} from '@/core/reader/layout'
import { PageSurface } from './PageSurface'
import { useGestures } from './useGestures'
import { READ_LINE, type ReadingPoint, type ViewProps } from './viewTypes'

const GAP = 12

/** Todas as páginas em sequência. Só as próximas da tela existem de verdade. */
export function ScrollView({
  ref,
  doc,
  pageSizes,
  marginsFor,
  onMargins,
  hasText,
  area,
  fit,
  zoom,
  onZoom,
  target,
  page,
  onMove,
  onTap,
  annotations,
  onOpenAnnotation,
}: ViewProps) {
  const root = useRef<HTMLDivElement>(null)
  const point = useRef<ReadingPoint>(target)
  const pendingFrame = useRef(0)

  const { frames, layout, width } = useMemo(() => {
    const frames = pageSizes.map((size, i) =>
      frameFor(size, marginsFor(i + 1), area, fit, zoom),
    )
    return {
      frames,
      layout: buildScrollLayout(
        frames.map((f) => f.height),
        GAP,
      ),
      width: Math.max(area.width, ...frames.map((f) => f.width)),
    }
  }, [pageSizes, marginsFor, area, fit, zoom])

  const [range, setRange] = useState<[number, number]>([target.page, target.page])

  const updateRange = (scrollTop: number) => {
    // Uma tela de folga para cada lado.
    const first = pageAtOffset(layout, scrollTop - area.height)
    const last = pageAtOffset(layout, scrollTop + area.height * 2)
    setRange((old) => (old[0] === first && old[1] === last ? old : [first, last]))
  }

  const show = ({ page: n, y }: ReadingPoint) => {
    const element = root.current!
    const top = layout.tops[n - 1]!
    element.scrollTop =
      y > 0 ? top + yToFrame(frames[n - 1]!, y) - READ_LINE * area.height : top
    updateRange(element.scrollTop)
  }

  useLayoutEffect(() => {
    point.current = target
  }, [target])

  // Roda ao saltar e sempre que as medidas mudam, para manter o mesmo ponto na tela.
  useLayoutEffect(() => {
    show(point.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `show` deriva destes valores
  }, [target, layout])

  const onScroll = () => {
    cancelAnimationFrame(pendingFrame.current)
    pendingFrame.current = requestAnimationFrame(() => {
      const element = root.current
      if (!element) return
      const { scrollTop } = element
      updateRange(scrollTop)
      const isAtEnd =
        layout.total > area.height && scrollTop + element.clientHeight >= layout.total - 2
      const line = scrollTop + READ_LINE * area.height
      const n = isAtEnd ? pageSizes.length : pageAtOffset(layout, line)
      const next = {
        page: n,
        y: isAtEnd ? 1 : frameToY(frames[n - 1]!, line - layout.tops[n - 1]!),
      }
      point.current = next
      onMove(next)
    })
  }

  useImperativeHandle(ref, () => ({
    scrollBy: (px) => root.current!.scrollBy({ top: px }),
    advance(direction) {
      const isSmooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
      root.current!.scrollBy({
        top: direction * area.height * 0.88,
        behavior: isSmooth ? 'smooth' : 'instant',
      })
    },
  }))

  useGestures(root, { zoom, onZoom, onTap })

  const pages = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i)

  return (
    <div
      ref={root}
      data-scroller
      className="absolute inset-0 overflow-y-auto overscroll-contain"
      style={{ overflowX: width > area.width + 1 ? 'auto' : 'hidden', touchAction: 'pan-x pan-y' }}
      onScroll={onScroll}
    >
      <div data-zoom-content className="relative" style={{ width, height: layout.total }}>
        {pages.map((n) => {
          const frame = frames[n - 1]
          if (!frame) return null
          return (
            <div
              key={n}
              className="absolute"
              style={{ top: layout.tops[n - 1], left: (width - frame.width) / 2 }}
            >
              <PageSurface
                doc={doc}
                page={n}
                frame={frame}
                priority={Math.abs(n - page)}
                hasText={hasText}
                delay={80}
                onMargins={onMargins}
                annotations={annotations.get(n)}
                onOpenAnnotation={onOpenAnnotation}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
