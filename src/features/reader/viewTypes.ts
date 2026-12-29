import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Ref } from 'react'
import type { Area, Fit } from '@/core/reader/layout'
import type { Annotation, Margins } from '@/data/schema'
import type { TapPoint, TapZone } from './useGestures'

/** Altura da linha de leitura na tela: a posição salva é a do texto que está nela. */
export const READ_LINE = 0.3

export interface ReadingPoint {
  page: number
  y: number
  /** Posição no texto canônico, quando já é conhecida (modo texto e destaques). */
  offset?: number
}

/** Ordem para mostrar um ponto; `id` muda a cada ordem, mesmo que o ponto seja igual. */
export interface NavTarget extends ReadingPoint {
  id: number
}

export interface ViewHandle {
  /** Avança ou volta rolando a página, se ela não couber na tela. */
  advance: (direction: 1 | -1) => void
  scrollBy: (px: number) => void
}

export interface ViewProps {
  ref: Ref<ViewHandle>
  doc: PDFDocumentProxy
  pageSizes: [number, number][]
  marginsFor: (page: number) => Margins
  onMargins?: (page: number, margins: Margins | null) => void
  hasText: boolean
  area: Area
  fit: Fit
  zoom: number
  onZoom: (zoom: number) => void
  target: NavTarget
  page: number
  /** Posição mudou por rolagem. */
  onMove: (point: ReadingPoint) => void
  onTurn: (direction: 1 | -1) => void
  onTap: (zone: TapZone, point: TapPoint) => void
  annotations: ReadonlyMap<number, Annotation[]>
  onOpenAnnotation: (id: string) => void
}
