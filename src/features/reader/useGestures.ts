import { useEffect, useEffectEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'

export const MIN_ZOOM = 1
export const MAX_ZOOM = 5
export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))

const MOVE_THRESHOLD = 10
/** Segurar mais que isto antes de mover é início de seleção, não de deslize. */
const LONG_PRESS = 350

export type TapZone = 'left' | 'center' | 'right'

/** Ponto do toque, em coordenadas da tela. */
export interface TapPoint {
  x: number
  y: number
}

interface GestureOptions {
  zoom: number
  onZoom: (zoom: number) => void
  onTap: (zone: TapZone, point: TapPoint) => void
  /** Pinça onde não há página para ampliar: recebe a escala quando ela termina. */
  onPinch?: (scale: number) => void
  /** Permite arrastar a página para o lado. Ausente na rolagem contínua. */
  swipe?: {
    enabled: boolean
    /** Antes do primeiro movimento. */
    onStart: () => void
    onMove: (dx: number) => void
    onEnd: (dx: number, velocity: number) => void
  }
}

const hasSelection = () => {
  const selection = document.getSelection()
  return selection !== null && !selection.isCollapsed
}

/**
 * Toque, deslize e pinça. `scrollerSelector` é o elemento que rola (há um por
 * página no modo paginado) e `[data-zoom-content]` é o que cresce na pinça.
 */
export function useGestures(root: RefObject<HTMLElement | null>, options: GestureOptions): void {
  const { zoom } = options
  const emitTap = useEffectEvent(options.onTap)
  const emitZoom = useEffectEvent(options.onZoom)
  const currentZoom = useEffectEvent(() => zoom)
  const swipe = useEffectEvent(() => options.swipe)
  const emitPinch = useEffectEvent((scale: number) => options.onPinch?.(scale))

  useEffect(() => {
    const element = root.current!
    const controller = new AbortController()
    const { signal } = controller

    let state: 'idle' | 'pending' | 'swipe' | 'pinch' | 'ignore' = 'idle'
    let startX = 0
    let startY = 0
    let startTime = 0
    let suppressTapUntil = 0
    let selectedOnPress = false
    let pointerType = 'mouse'
    let pinch: PinchState | undefined
    /** Distância entre os dedos na pinça sem página, no início e agora. */
    let spread: { from: number; to: number } | undefined

    element.addEventListener(
      'pointerdown',
      (e) => {
        pointerType = e.pointerType
        // O navegador desfaz a seleção antes do click; por isso é preciso anotar aqui.
        selectedOnPress = hasSelection()
      },
      { signal, capture: true },
    )

    element.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 2) {
          if (state === 'swipe') swipe()?.onEnd(0, 0)
          e.preventDefault()
          pinch = startPinch(element, e.touches, currentZoom())
          state = pinch ? 'pinch' : 'ignore'
          const { distance } = middle(e.touches)
          spread = pinch ? undefined : { from: distance, to: distance }
          return
        }
        if (e.touches.length > 2) return
        const touch = e.touches[0]!
        startX = touch.clientX
        startY = touch.clientY
        startTime = e.timeStamp
        state = hasSelection() ? 'ignore' : 'pending'
      },
      { signal, passive: false },
    )

    element.addEventListener(
      'touchmove',
      (e) => {
        if (state === 'pinch' && pinch && e.touches.length >= 2) {
          e.preventDefault()
          movePinch(pinch, e.touches)
          return
        }
        if (spread && e.touches.length >= 2) {
          e.preventDefault()
          spread.to = middle(e.touches).distance
          return
        }
        const touch = e.touches[0]!
        const dx = touch.clientX - startX
        const dy = touch.clientY - startY
        if (state === 'pending' && Math.hypot(dx, dy) > MOVE_THRESHOLD) {
          const isHorizontal = Math.abs(dx) > Math.abs(dy) * 1.2
          const isQuick = e.timeStamp - startTime < LONG_PRESS
          state = isHorizontal && isQuick && swipe()?.enabled ? 'swipe' : 'ignore'
          if (state === 'swipe') swipe()?.onStart()
        }
        if (state === 'swipe') {
          if (e.cancelable) e.preventDefault()
          swipe()?.onMove(dx)
        }
      },
      { signal, passive: false },
    )

    const onTouchEnd = (e: TouchEvent) => {
      if (spread) {
        const scale = spread.to / Math.max(1, spread.from)
        spread = undefined
        suppressTapUntil = e.timeStamp + 400
        if (e.type === 'touchend') emitPinch(scale)
      }
      if (state === 'pinch' && pinch) {
        const finished = pinch
        pinch = undefined
        state = 'ignore'
        suppressTapUntil = e.timeStamp + 400
        endPinch(finished, emitZoom)
      } else if (state === 'swipe') {
        state = 'idle'
        suppressTapUntil = e.timeStamp + 400
        const dx = e.type === 'touchcancel' ? 0 : e.changedTouches[0]!.clientX - startX
        swipe()?.onEnd(dx, dx / Math.max(1, e.timeStamp - startTime))
      }
      if (e.touches.length === 0) state = 'idle'
    }
    element.addEventListener('touchend', onTouchEnd, { signal })
    element.addEventListener('touchcancel', onTouchEnd, { signal })

    // Zoom do próprio Safari, que ignora touch-action em alguns casos.
    element.addEventListener('gesturestart', (e) => e.preventDefault(), { signal })

    element.addEventListener(
      'click',
      (e) => {
        if (e.timeStamp < suppressTapUntil || selectedOnPress || hasSelection()) return
        // Botões sobre a página, como as notas soltas, cuidam do próprio toque.
        if ((e.target as Element).closest('button')) return
        const bounds = element.getBoundingClientRect()
        const x = (e.clientX - bounds.left) / bounds.width
        // Com mouse, a faixa lateral é menor para não atrapalhar a seleção.
        const edge = pointerType === 'mouse' ? 0.12 : 0.28
        emitTap(x < edge ? 'left' : x > 1 - edge ? 'right' : 'center', {
          x: e.clientX,
          y: e.clientY,
        })
      },
      { signal },
    )

    // Pinça no trackpad e Ctrl + roda do mouse chegam como wheel com ctrlKey.
    element.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey) return
        e.preventDefault()
        const target = zoomTarget(element, e.clientX, e.clientY)
        if (!target) return
        const next = clampZoom(currentZoom() * Math.exp(-e.deltaY * 0.01))
        flushSync(() => emitZoom(next))
        keepPointInPlace(target, e.clientX, e.clientY)
      },
      { signal, passive: false },
    )

    return () => controller.abort()
  }, [root])
}

interface ZoomTarget {
  scroller: HTMLElement
  frame: HTMLElement
  /** Ponto da página sob os dedos, de 0 a 1. */
  fx: number
  fy: number
}

interface PinchState extends ZoomTarget {
  content: HTMLElement
  zoom: number
  scale: number
  distance: number
  startX: number
  startY: number
  x: number
  y: number
}

const middle = (t: TouchList) => ({
  x: (t[0]!.clientX + t[1]!.clientX) / 2,
  y: (t[0]!.clientY + t[1]!.clientY) / 2,
  distance: Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY),
})

function zoomTarget(root: HTMLElement, x: number, y: number): ZoomTarget | undefined {
  const under = document.elementsFromPoint(x, y).find((el) => root.contains(el))
  const scroller = under?.closest<HTMLElement>('[data-scroller]')
  // Fora de qualquer página (margem da tela), usa a página mais próxima do centro.
  const frame =
    under?.closest<HTMLElement>('[data-page]') ??
    scroller?.querySelector<HTMLElement>('[data-page]')
  if (!scroller || !frame) return undefined
  const rect = frame.getBoundingClientRect()
  return { scroller, frame, fx: (x - rect.left) / rect.width, fy: (y - rect.top) / rect.height }
}

function startPinch(root: HTMLElement, touches: TouchList, zoom: number): PinchState | undefined {
  const { x, y, distance } = middle(touches)
  const target = zoomTarget(root, x, y)
  const content = target?.frame.closest<HTMLElement>('[data-zoom-content]')
  if (!target || !content) return undefined
  const rect = content.getBoundingClientRect()
  content.style.transformOrigin = `${x - rect.left}px ${y - rect.top}px`
  content.style.willChange = 'transform'
  return { ...target, content, zoom, scale: 1, distance, startX: x, startY: y, x, y }
}

/** Durante a pinça só um transform muda; o desenho nítido vem depois. */
function movePinch(pinch: PinchState, touches: TouchList) {
  const { x, y, distance } = middle(touches)
  pinch.scale = clampZoom((pinch.zoom * distance) / pinch.distance) / pinch.zoom
  pinch.x = x
  pinch.y = y
  pinch.content.style.transform = `translate(${x - pinch.startX}px, ${y - pinch.startY}px) scale(${pinch.scale})`
}

function endPinch(pinch: PinchState, setZoom: (zoom: number) => void) {
  let zoom = pinch.zoom * pinch.scale
  // Perto do tamanho normal, encaixa nele.
  if (zoom < 1.08) zoom = 1
  pinch.content.style.transform = ''
  pinch.content.style.transformOrigin = ''
  pinch.content.style.willChange = ''
  flushSync(() => setZoom(zoom))
  keepPointInPlace(pinch, pinch.x, pinch.y)
}

function keepPointInPlace({ scroller, frame, fx, fy }: ZoomTarget, x: number, y: number) {
  const rect = frame.getBoundingClientRect()
  scroller.scrollLeft += rect.left + fx * rect.width - x
  scroller.scrollTop += rect.top + fy * rect.height - y
}
