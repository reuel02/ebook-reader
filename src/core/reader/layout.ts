import type { Margins } from '@/data/schema'

export type Fit = 'width' | 'page'

export interface Frame {
  /** Pixels por ponto do PDF. */
  scale: number
  /** Página inteira, sem corte. */
  fullWidth: number
  fullHeight: number
  /** Parte visível, depois do corte de margens. */
  width: number
  height: number
  margins: Margins
}

export interface Area {
  width: number
  height: number
}

/** Acima disso, "ajustar à largura" deixaria a linha longa demais no desktop. */
const MAX_FIT_WIDTH = 920

export function frameFor(
  size: readonly [number, number],
  margins: Margins,
  area: Area,
  fit: Fit,
  zoom: number,
): Frame {
  const croppedWidth = size[0] * (1 - margins.left - margins.right)
  const croppedHeight = size[1] * (1 - margins.top - margins.bottom)
  const byWidth = Math.min(area.width, MAX_FIT_WIDTH) / croppedWidth
  const scale = (fit === 'width' ? byWidth : Math.min(byWidth, area.height / croppedHeight)) * zoom
  return {
    scale,
    fullWidth: size[0] * scale,
    fullHeight: size[1] * scale,
    width: croppedWidth * scale,
    height: croppedHeight * scale,
    margins,
  }
}

/** Converte altura na página inteira (0 a 1) em pixels dentro da parte visível. */
export function yToFrame(frame: Frame, y: number): number {
  return (y - frame.margins.top) * frame.fullHeight
}

export function frameToY(frame: Frame, px: number): number {
  return Math.min(1, Math.max(0, px / frame.fullHeight + frame.margins.top))
}

export interface ScrollLayout {
  /** Topo de cada página, em pixels; índice 0 é a página 1. */
  tops: number[]
  total: number
}

export function buildScrollLayout(heights: readonly number[], gap: number): ScrollLayout {
  const tops: number[] = []
  let total = 0
  for (const height of heights) {
    tops.push(total)
    total += height + gap
  }
  return { tops, total: Math.max(0, total - gap) }
}

/** Página (a partir de 1) que contém a altura `offset`. */
export function pageAtOffset(layout: ScrollLayout, offset: number): number {
  let low = 0
  let high = layout.tops.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (layout.tops[middle]! <= offset) low = middle
    else high = middle - 1
  }
  return low + 1
}

/** Escala do canvas em relação ao CSS, respeitando a tela e o limite de pixels. */
export function canvasRatio(
  width: number,
  height: number,
  devicePixelRatio: number,
  maxPixels: number,
): number {
  return Math.min(devicePixelRatio, Math.sqrt(maxPixels / (width * height)))
}
