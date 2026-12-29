import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { firstPoint, flowRuns, rectOfPoint } from './flowGeometry'
import { TextSection } from './TextSection'
import { Preparing, toReadingPoint, type TextFlowProps } from './TextView'
import { scaleText } from './textLayout'
import { useGestures } from './useGestures'
import { useSectionContents } from './useSections'
import { READ_LINE } from './viewTypes'

const TOP = 28
const BOTTOM = 48
/** Altura de uma página do PDF em texto, até medir a primeira seção. */
const FIRST_GUESS = 900
const IDLE = 200

/**
 * Texto em rolagem contínua. As seções só existem perto da tela e a altura das
 * demais é estimada. Uma delas, a que está sendo lida, tem lugar fixo; as outras
 * se acomodam em volta. Assim, descobrir a altura real de uma seção acima não
 * empurra o texto que está na tela.
 */
export function TextScrollView({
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
  const { plan } = sections
  const place = useRef({ point: target.point, isPageStart: target.isPageStart })
  /** Falta rolar até o ponto pedido. */
  const mustPlace = useRef(true)
  /** Rolagem feita pelo app, que não conta como movimento da pessoa. */
  const ownScroll = useRef(-1)
  const pendingFrame = useRef(0)
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const isTouching = useRef(false)

  const [shownTarget, setShownTarget] = useState(target)
  const [range, setRange] = useState<[number, number]>([target.section, target.section])
  const [fixed, setFixed] = useState({ section: target.section, top: 0 })
  const [measured, setMeasured] = useState<{ key: string; heights: ReadonlyMap<number, number> }>({
    key: layout.key,
    heights: new Map(),
  })
  const contents = useSectionContents(sections, range[0] - 1, range[1] + 1)

  const { tops, heights, total } = useMemo(() => {
    const known = measured.key === layout.key ? measured.heights : new Map<number, number>()
    const pagesIn = (i: number) => plan[i]!.last - plan[i]!.first + 1
    let pages = 0
    let sum = 0
    for (const [i, height] of known) {
      pages += pagesIn(i)
      sum += height
    }
    const perPage = pages > 0 ? sum / pages : FIRST_GUESS
    const heights = plan.map((_, i) => known.get(i) ?? pagesIn(i) * perPage)
    const tops: number[] = []
    tops[fixed.section] = fixed.top
    for (let i = fixed.section - 1; i >= 0; i--) tops[i] = tops[i + 1]! - heights[i]!
    for (let i = fixed.section + 1; i < plan.length; i++) tops[i] = tops[i - 1]! + heights[i - 1]!
    return { tops, heights, total: tops.at(-1)! + heights.at(-1)! + BOTTOM }
  }, [measured, layout.key, plan, fixed])

  if (shownTarget !== target) {
    setShownTarget(target)
    setRange([target.section, target.section])
    // Um lugar provisório: a sobra ou a falta no começo do livro se acerta depois.
    setFixed({ section: target.section, top: Math.max(TOP, tops[target.section]!) })
  }

  const sectionAt = (y: number) => {
    const found = tops.findLastIndex((top) => top <= y)
    return Math.max(0, found)
  }

  const updateRange = (scrollTop: number) => {
    const first = sectionAt(scrollTop - area.height)
    const last = sectionAt(scrollTop + area.height * 2)
    setRange((old) => (old[0] === first && old[1] === last ? old : [first, last]))
  }

  const alignStartNow = useRef<() => void>(() => {})
  /** Espera a rolagem parar para acertar o começo. */
  const settle = () => {
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => alignStartNow.current(), IDLE)
  }

  /** Tira a sobra, ou a falta, de espaço antes do começo do livro. */
  const alignStart = () => {
    const element = root.current
    if (!element) return
    if (isTouching.current) return settle()
    const excess = tops[0]! - TOP
    const isNear = element.scrollTop < area.height * 2 || range[0] === 0
    if (Math.abs(excess) < 1 || !isNear) return
    const { scrollTop } = element
    flushSync(() => setFixed((old) => ({ ...old, top: old.top - excess })))
    element.scrollTop = scrollTop - excess
    ownScroll.current = element.scrollTop
  }
  useLayoutEffect(() => {
    alignStartNow.current = alignStart
  })
  useLayoutEffect(() => () => clearTimeout(idleTimer.current), [])

  useLayoutEffect(() => {
    place.current = { point: target.point, isPageStart: target.isPageStart }
    mustPlace.current = true
  }, [target])

  // Letra ou tela mudaram: o ponto que estava sendo lido continua no lugar.
  useLayoutEffect(() => {
    mustPlace.current = true
  }, [layout.key])

  // Mede as seções novas e só então, com tudo no lugar, rola até o ponto pedido.
  // Roda a cada desenho, mas só grava quando alguma altura mudou.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const element = root.current!
    const next = new Map(measured.key === layout.key ? measured.heights : [])
    let changed = measured.key !== layout.key
    for (const section of element.querySelectorAll<HTMLElement>('[data-section]')) {
      const i = Number(section.dataset.section)
      const height = section.getBoundingClientRect().height
      if (Math.abs((next.get(i) ?? -1) - height) > 0.5) {
        next.set(i, height)
        changed = true
      }
    }
    if (changed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- só depois de montado dá para medir
      setMeasured({ key: layout.key, heights: next })
      return
    }
    if (!mustPlace.current) return
    const section = element.querySelector<HTMLElement>(`[data-section="${fixed.section}"]`)
    if (!section) return
    mustPlace.current = false
    const { point, isPageStart } = place.current
    const rect = rectOfPoint(flowRuns(section), point)
    const top = (rect?.top ?? section.getBoundingClientRect().top) + element.scrollTop
    const y = top - element.getBoundingClientRect().top
    element.scrollTop = y - (isPageStart ? TOP : READ_LINE * area.height)
    ownScroll.current = element.scrollTop
    updateRange(element.scrollTop)
    settle()
  })

  const readFrame = () => {
    const element = root.current
    if (!element) return
    const { scrollTop } = element
    updateRange(scrollTop)
    if (Math.abs(scrollTop - ownScroll.current) < 2) return
    ownScroll.current = -1

    const isAtEnd =
      contents.has(plan.length - 1) &&
      total > area.height &&
      scrollTop + element.clientHeight >= total - 2
    const line = scrollTop + READ_LINE * area.height
    const i = isAtEnd ? plan.length - 1 : sectionAt(line)
    const section = element.querySelector<HTMLElement>(`[data-section="${i}"]`)
    const content = contents.get(i)
    if (!section || !content) return
    if (i !== fixed.section) setFixed({ section: i, top: tops[i]! })
    const lineOnScreen = element.getBoundingClientRect().top + READ_LINE * area.height
    const point = firstPoint(flowRuns(section), (rect) => rect.bottom < lineOnScreen) ?? {
      page: plan[i]!.last,
      offset: 0,
    }
    place.current = { point, isPageStart: false }
    onMove(
      isAtEnd && point.page < pageCount
        ? { page: pageCount, y: 0, offset: 0 }
        : toReadingPoint(content, point),
    )
  }
  const readFrameNow = useRef(readFrame)
  useLayoutEffect(() => {
    readFrameNow.current = readFrame
  })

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

  useGestures(root, { zoom: 1, onZoom: () => {}, onPinch: scaleText, onTap })

  const mounted = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i)

  return (
    <div
      ref={root}
      data-scroller
      data-text-view
      className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain"
      style={{ touchAction: 'pan-y', overflowAnchor: 'none' }}
      onScroll={() => {
        cancelAnimationFrame(pendingFrame.current)
        pendingFrame.current = requestAnimationFrame(() => readFrameNow.current())
        settle()
      }}
      onTouchStart={() => (isTouching.current = true)}
      onTouchEnd={(e) => (isTouching.current = e.touches.length > 0)}
      onTouchCancel={() => (isTouching.current = false)}
    >
      {!contents.has(fixed.section) && <Preparing />}
      <div className="relative" style={{ height: total }}>
        {mounted.map((i) => {
          const content = contents.get(i)
          if (!content || heights[i] === undefined) return null
          return (
            <TextSection
              key={i}
              index={i}
              content={content}
              annotations={annotations}
              onShowPage={onShowPage}
              className="absolute flow-root"
              style={{
                ...layout.style,
                top: tops[i],
                left: Math.floor((area.width - layout.width) / 2),
                width: layout.width,
              }}
            />
          )
        })}
      </div>
    </div>
  )
}
