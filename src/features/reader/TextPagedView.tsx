import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { TextPoint } from '@/data/schema'
import { firstPoint, flowRuns, rectOfPoint } from './flowGeometry'
import { TextSection } from './TextSection'
import { Preparing, toReadingPoint, type TextFlowProps } from './TextView'
import { scaleText } from './textLayout'
import { useGestures } from './useGestures'
import { useSectionContents } from './useSections'

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Espaço livre no alto, para o marcador de página, e embaixo da coluna. */
const TOP = 28
const BOTTOM = 8

/**
 * Texto em telas, com colunas CSS: cada coluna é uma tela. A seção atual e as
 * vizinhas ficam lado a lado, e virar a página só desloca a faixa inteira.
 */
export function TextPagedView({
  ref,
  pageCount,
  sections,
  layout,
  area,
  target,
  onMove,
  onTap,
  annotations,
  onShowPage,
}: TextFlowProps) {
  const root = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const isTurning = useRef(false)
  /** O que precisa estar na tela; continua valendo quando a letra ou a tela mudam. */
  const anchor = useRef<TextPoint | 'start' | 'end'>(target.point)
  const [shownTarget, setShownTarget] = useState(target)
  const [index, setIndex] = useState(target.section)
  const [screen, setScreen] = useState(0)
  const [counts, setCounts] = useState<Record<number, number>>({})
  const contents = useSectionContents(sections, index - 1, index + 1)
  const { plan } = sections
  const stride = Math.floor(area.width)
  const gap = stride - layout.width

  if (shownTarget !== target) {
    setShownTarget(target)
    setIndex(target.section)
  }

  const sectionElement = (i: number) =>
    root.current!.querySelector<HTMLElement>(`[data-section="${i}"]`)

  const screenOf = (rect: DOMRect, element: HTMLElement) =>
    Math.max(0, Math.floor((rect.left - element.getBoundingClientRect().left + 1) / stride))

  /** Primeiro texto de uma tela. */
  const pointOf = (i: number, n: number): TextPoint => {
    const element = sectionElement(i)!
    const left = element.getBoundingClientRect().left + n * stride - 1
    return (
      firstPoint(flowRuns(element), (rect) => rect.left < left) ?? { page: plan[i]!.first, offset: 0 }
    )
  }

  const report = (point: TextPoint, i: number, n: number, count: number) => {
    // A última tela é o fim do livro, mesmo que comece antes da última página.
    const isEnd = i === plan.length - 1 && n === count - 1 && point.page < pageCount
    onMove(
      isEnd ? { page: pageCount, y: 0, offset: 0 } : toReadingPoint(contents.get(i)!, point),
    )
  }

  const slideTo = (offset: number, animate: boolean, from = screen) => {
    const element = track.current
    if (!element) return
    element.style.transition = animate && !reducedMotion() ? 'transform 180ms ease-out' : 'none'
    element.style.transform = `translateX(${offset - from * stride}px)`
  }

  useLayoutEffect(() => {
    anchor.current = target.point
  }, [target])

  // Conta as telas e acha a do ponto atual, ao saltar e quando as linhas mudam de lugar.
  useLayoutEffect(() => {
    const next: Record<number, number> = {}
    for (const element of root.current!.querySelectorAll<HTMLElement>('[data-section]')) {
      const runs = flowRuns(element)
      const last = runs.at(-1)
      const end = last && rectOfPoint([last], { page: last.page, offset: last.offset + last.length - 1 })
      next[Number(element.dataset.section)] = end ? screenOf(end, element) + 1 : 1
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só depois de montado dá para medir
    setCounts(next)
    const count = next[index]
    if (count === undefined) return
    const wanted = anchor.current
    if (typeof wanted === 'string') {
      const n = wanted === 'start' ? 0 : count - 1
      setScreen(n)
      const point = pointOf(index, n)
      anchor.current = point
      report(point, index, n, count)
      return
    }
    const element = sectionElement(index)!
    const rect = rectOfPoint(flowRuns(element), wanted)
    setScreen(rect ? Math.min(count - 1, screenOf(rect, element)) : 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as funções derivam destes valores
  }, [target, index, contents, layout.key])

  useLayoutEffect(() => {
    slideTo(0, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `slideTo` deriva destes valores
  }, [screen, index, stride])

  const count = counts[index] ?? 1
  const canTurn = (direction: 1 | -1) =>
    contents.has(index) &&
    (direction > 0
      ? screen < count - 1 || index < plan.length - 1
      : screen > 0 || index > 0)

  const turn = (direction: 1 | -1) => {
    if (!canTurn(direction)) return
    const n = screen + direction
    if (n >= 0 && n < count) {
      const point = pointOf(index, n)
      anchor.current = point
      setScreen(n)
      report(point, index, n, count)
    } else {
      anchor.current = direction > 0 ? 'start' : 'end'
      setIndex(index + direction)
    }
  }

  useImperativeHandle(ref, () => ({ scrollBy: () => {}, advance: turn }))

  useGestures(root, {
    zoom: 1,
    onZoom: () => {},
    onPinch: scaleText,
    onTap,
    swipe: {
      enabled: true,
      onMove(dx) {
        if (isTurning.current) return
        slideTo(canTurn(dx < 0 ? 1 : -1) ? dx : dx / 4, false)
      },
      onEnd(dx, velocity) {
        if (isTurning.current) return
        const direction = dx < 0 ? 1 : -1
        const isFar = Math.abs(dx) > stride * 0.25 || Math.abs(velocity) > 0.35
        if (!isFar || dx === 0 || !canTurn(direction)) return slideTo(0, true)
        isTurning.current = true
        slideTo(-direction * stride, true)
        setTimeout(
          () => {
            flushSync(() => turn(direction))
            isTurning.current = false
          },
          reducedMotion() ? 0 : 180,
        )
      },
    },
  })

  const leftOf = (i: number) => {
    if (i < index) return -(counts[i] ?? 1) * stride
    return i > index ? count * stride : 0
  }

  return (
    <div ref={root} data-text-view className="absolute inset-0 overflow-clip" style={{ touchAction: 'pan-y' }}>
      {!contents.has(index) && <Preparing />}
      <div ref={track} className="absolute inset-0">
        {[index - 1, index, index + 1].map((i) => {
          const content = contents.get(i)
          if (!content) return null
          return (
            <TextSection
              key={i}
              index={i}
              content={content}
              annotations={annotations}
              onShowPage={onShowPage}
              inert={i !== index}
              className="absolute"
              style={{
                ...layout.style,
                top: TOP,
                left: leftOf(i) + gap / 2,
                width: layout.width,
                height: area.height - TOP - BOTTOM,
                columnWidth: layout.width,
                columnGap: gap,
                columnFill: 'auto',
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
