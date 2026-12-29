import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useState, type Ref } from 'react'
import { textOffsetAt } from '@/core/pdf/pageContent'
import type { Area } from '@/core/reader/layout'
import type { Annotation, TextPoint } from '@/data/schema'
import { usePrefs } from '@/features/settings/prefs'
import { textLayout, type TextLayout } from './textLayout'
import { TextPagedView } from './TextPagedView'
import { TextScrollView } from './TextScrollView'
import type { TapPoint, TapZone } from './useGestures'
import { findSection, useSections, type SectionContent, type Sections } from './useSections'
import type { NavTarget, ReadingPoint, ViewHandle } from './viewTypes'

interface TextViewProps {
  ref: Ref<ViewHandle>
  doc: PDFDocumentProxy
  pageCount: number
  /** Páginas em que começam os capítulos. */
  chapters: readonly number[]
  area: Area
  target: NavTarget
  onMove: (point: ReadingPoint) => void
  onTap: (zone: TapZone, point: TapPoint) => void
  annotations: ReadonlyMap<number, Annotation[]>
  /** Mostra uma página no modo página. */
  onShowPage: (page: number) => void
}

/** Ponto pedido, já localizado no texto. Um objeto novo a cada pedido. */
export interface TextTarget {
  section: number
  point: TextPoint
  /** Pediu a página, e não um trecho dela: o começo vai para o alto da tela. */
  isPageStart: boolean
}

export interface TextFlowProps
  extends Pick<TextViewProps, 'ref' | 'pageCount' | 'area' | 'onMove' | 'onTap' | 'annotations' | 'onShowPage'> {
  sections: Sections
  layout: TextLayout
  target: TextTarget
}

export function TextView({ doc, chapters, target, ...props }: TextViewProps) {
  const { pageCount, area } = props
  const { flow, textFont, textSize, textSpacing, textMargins } = usePrefs()
  const sections = useSections(doc, pageCount, chapters)
  const [found, setFound] = useState<TextTarget | null>(null)
  const hasFonts = useFonts()
  const layout = useMemo(
    () => textLayout({ textFont, textSize, textSpacing, textMargins }, area),
    [textFont, textSize, textSpacing, textMargins, area],
  )

  useEffect(() => {
    let cancelled = false
    const locate = async (): Promise<TextTarget> => {
      const { page, y } = target
      const offset =
        target.offset ?? (y > 0 ? await textOffsetAt(doc, page, y).catch(() => null) : null)
      const point = { page, offset: offset ?? 0 }
      const isPageStart = offset === null
      return { point, isPageStart, section: await findSection(sections, point, isPageStart) }
    }
    void locate().then((next) => !cancelled && setFound(next))
    return () => {
      cancelled = true
    }
  }, [doc, sections, target])

  if (!found || !hasFonts) return <Preparing />
  const View = flow === 'scroll' ? TextScrollView : TextPagedView
  return <View {...props} sections={sections} layout={layout} target={found} />
}

export function Preparing() {
  return (
    <p role="status" className="absolute inset-0 flex items-center justify-center text-muted">
      Preparando o texto…
    </p>
  )
}

/** Espera as letras do app: trocá-las depois mudaria a quebra das linhas. */
function useFonts(): boolean {
  const [isReady, setIsReady] = useState(false)
  useEffect(() => {
    let cancelled = false
    const ready = () => !cancelled && setIsReady(true)
    const timer = setTimeout(ready, 2000)
    Promise.all([
      document.fonts.load('1rem "Literata Variable"'),
      document.fonts.load('1rem "Atkinson Hyperlegible Next Variable"'),
    ]).then(ready, ready)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])
  return isReady
}

/** Completa um ponto do texto com a altura dele na página, para o modo página. */
export function toReadingPoint({ pages }: SectionContent, { page, offset }: TextPoint): ReadingPoint {
  const source = pages.get(page)
  const line = source?.lines.findLast((l) => l.start <= offset)
  const isPageStart = !line || line === source!.lines[0]
  return { page, offset, y: isPageStart ? 0 : line.y / source!.height }
}
