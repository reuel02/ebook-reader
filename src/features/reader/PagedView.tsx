import { useImperativeHandle, useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { frameFor, frameToY, yToFrame, type Frame } from '@/core/reader/layout'
import { PageSurface } from './PageSurface'
import { useGestures } from './useGestures'
import { READ_LINE, type ViewProps } from './viewTypes'

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Uma página por vez. As vizinhas ficam prontas ao lado, para virar na hora. */
export function PagedView({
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
  onTurn,
  onTap,
  annotations,
  onOpenAnnotation,
}: ViewProps) {
  const root = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const isTurning = useRef(false)
  const y = useRef(target.y)
  const pageCount = pageSizes.length

  const frame = (n: number, z: number): Frame =>
    frameFor(pageSizes[n - 1]!, marginsFor(n), area, fit, z)
  const current = frame(page, zoom)
  const { width: frameWidth, height: frameHeight } = current

  const scroller = () =>
    root.current!.querySelector<HTMLElement>(`[data-scroller][data-slide="${page}"]`)!

  // Mostra o ponto pedido ao abrir, virar ou saltar.
  useLayoutEffect(() => {
    y.current = target.y
  }, [target])

  // Reaplica a altura quando a página muda de tamanho (giro da tela, corte, zoom).
  useLayoutEffect(() => {
    const element = scroller()
    element.scrollTop = y.current > 0 ? yToFrame(current, y.current) - READ_LINE * area.height : 0
    // eslint-disable-next-line react-hooks/exhaustive-deps -- os demais valores derivam destes
  }, [target, frameWidth, frameHeight, area])

  useImperativeHandle(ref, () => ({
    scrollBy: (px) => scroller().scrollBy({ top: px }),
    advance(direction) {
      const element = scroller()
      const max = element.scrollHeight - element.clientHeight
      const room = direction > 0 ? max - element.scrollTop : element.scrollTop
      if (room > 4) element.scrollBy({ top: direction * element.clientHeight * 0.88 })
      else onTurn(direction)
    },
  }))

  const slideTo = (offset: string, animate: boolean) => {
    const element = track.current!
    element.style.transition = animate && !reducedMotion() ? 'transform 180ms ease-out' : 'none'
    element.style.transform = `translateX(${offset})`
  }

  useGestures(root, {
    zoom,
    onZoom,
    onTap,
    swipe: {
      enabled: frameWidth <= area.width + 1,
      onMove(dx) {
        if (isTurning.current) return
        const blocked = (dx > 0 && page === 1) || (dx < 0 && page === pageCount)
        slideTo(`${blocked ? dx / 4 : dx}px`, false)
      },
      onEnd(dx, velocity) {
        if (isTurning.current) return
        const direction = dx < 0 ? 1 : -1
        const isFar = Math.abs(dx) > area.width * 0.25 || Math.abs(velocity) > 0.35
        const canTurn = direction > 0 ? page < pageCount : page > 1
        if (!isFar || !canTurn || dx === 0) return slideTo('0px', true)
        isTurning.current = true
        slideTo(`${-direction * 100}%`, true)
        setTimeout(
          () => {
            flushSync(() => onTurn(direction))
            slideTo('0px', false)
            isTurning.current = false
          },
          reducedMotion() ? 0 : 180,
        )
      },
    },
  })

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden">
      <div ref={track} className="absolute inset-0">
        {[page - 1, page, page + 1]
          .filter((n) => n >= 1 && n <= pageCount)
          .map((n) => (
            <div
              key={n}
              data-scroller
              data-slide={n}
              inert={n !== page}
              className="absolute inset-0 flex overflow-y-auto overscroll-contain"
              style={{
                left: `${(n - page) * 100}%`,
                right: `${(page - n) * 100}%`,
                overflowX: frameWidth > area.width + 1 ? 'auto' : 'hidden',
                touchAction: frameWidth > area.width + 1 ? 'pan-x pan-y' : 'pan-y',
              }}
              onScroll={(e) => {
                if (n !== page) return
                const { scrollTop } = e.currentTarget
                const next =
                  scrollTop <= 0 ? 0 : frameToY(current, scrollTop + READ_LINE * area.height)
                if (Math.abs(next - y.current) < 0.001) return
                y.current = next
                onMove({ page, y: next })
              }}
            >
              <div data-zoom-content className="m-auto">
                <PageSurface
                  doc={doc}
                  page={n}
                  // As vizinhas ficam sem zoom, para poupar memória.
                  frame={n === page ? current : frame(n, 1)}
                  priority={n === page ? 0 : n > page ? 1 : 2}
                  hasText={hasText}
                  onMargins={onMargins}
                  annotations={annotations.get(n)}
                  onOpenAnnotation={onOpenAnnotation}
                />
              </div>
            </div>
          ))}
      </div>
    </div>
  )
}
