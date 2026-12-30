import { memo, use, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { FlowBlock, Piece, TextBlock } from '@/core/reflow/blocks'
import { anchorRangeOnPage } from '@/core/text/anchor'
import type { Annotation, HighlightColor } from '@/data/schema'
import { secondaryButton } from '@/ui/buttons'
import { FoundContext } from './foundContext'
import { registerTextPages, type PageTextLayer } from './textSelection'
import type { SectionContent } from './useSections'

interface TextSectionProps {
  index: number
  content: SectionContent
  annotations: ReadonlyMap<number, Annotation[]>
  onShowPage: (page: number) => void
  className?: string
  style?: CSSProperties
  inert?: boolean
}

interface Mark {
  id: string
  color: HighlightColor
  hasNote: boolean
  from: number
  to: number
}

/** Destaques de cada página, como intervalos no texto canônico. */
function marksByPage(
  { blocks, pages }: SectionContent,
  annotations: ReadonlyMap<number, Annotation[]>,
): Map<number, Mark[]> {
  const result = new Map<number, Mark[]>()
  const used = new Set(blocks.flatMap((b) => (b.kind === 'figure' ? [] : b.pieces.map((p) => p.page))))
  for (const page of used) {
    const marks: Mark[] = []
    for (const { id, anchor, color, note } of annotations.get(page) ?? []) {
      const range = anchor && color && anchorRangeOnPage(anchor, page, pages.get(page)!.text)
      if (range) marks.push({ id, color, hasNote: note.trim() !== '', from: range[0], to: range[1] })
    }
    if (marks.length > 0) result.set(page, marks)
  }
  return result
}

/** Divide um pedaço nas bordas das marcas; onde dois destaques se cruzam, vale o mais novo. */
function splitPiece(
  { start, text }: Piece,
  marks: readonly Mark[],
  found: readonly [number, number] | undefined,
) {
  const end = start + text.length
  const cuts = new Set([start, end])
  const ranges = marks.map(({ from, to }) => [from, to] as const)
  for (const [from, to] of found ? [...ranges, found] : ranges) {
    if (from > start && from < end) cuts.add(from)
    if (to > start && to < end) cuts.add(to)
  }
  const sorted = [...cuts].sort((a, b) => a - b)
  return sorted.slice(0, -1).map((from, i) => ({
    start: from,
    text: text.slice(from - start, sorted[i + 1]! - start),
    mark: marks.findLast((m) => m.from <= from && m.to > from),
    isFound: found !== undefined && found[0] <= from && found[1] > from,
  }))
}

const NO_MARKS: Mark[] = []

function renderPieces({ pieces }: TextBlock, marks: ReadonlyMap<number, Mark[]>): ReactNode {
  return pieces.map((piece) => (
    <PieceText key={`${piece.page}-${piece.start}`} piece={piece} marks={marks.get(piece.page) ?? NO_MARKS} />
  ))
}

function PieceText({ piece, marks }: { piece: Piece; marks: readonly Mark[] }) {
  const found = use(FoundContext)
  const range = found?.page === piece.page ? found.range : undefined
  return (
    <>
      {piece.spaceBefore && ' '}
      {splitPiece(piece, marks, range).map(({ start, text, mark, isFound }) =>
        mark ? (
          <mark
            key={start}
            data-p={piece.page}
            data-o={start}
            data-highlight={mark.id}
            className={`${mark.hasNote ? 'has-note' : ''} ${isFound ? 'found' : ''}`}
            style={{ '--color': `var(--hl-${mark.color})` } as CSSProperties}
          >
            {text}
          </mark>
        ) : (
          <span
            key={start}
            data-p={piece.page}
            data-o={start}
            className={isFound ? 'found' : undefined}
          >
            {text}
          </span>
        ),
      )}
    </>
  )
}

function Block({
  block,
  marks,
  onShowPage,
}: {
  block: FlowBlock
  marks: ReadonlyMap<number, Mark[]>
  onShowPage: (page: number) => void
}) {
  if (block.kind === 'figure') {
    const { page } = block
    return (
      <div className="flow-figure" data-p={page} data-o={0} data-figure>
        <p>A página {page} é uma imagem e não aparece no modo texto.</p>
        <button type="button" className={secondaryButton} onClick={() => onShowPage(page)}>
          Ver a página {page}
        </button>
      </div>
    )
  }
  const text = renderPieces(block, marks)
  const className = block.isCentered ? 'flow-centered' : undefined
  if (block.kind === 'note') return <p className="flow-note">{text}</p>
  if (block.kind === 'paragraph') return <p className={className}>{text}</p>
  if (block.level === 1) return <h2 className={className}>{text}</h2>
  if (block.level === 2) return <h3 className={className}>{text}</h3>
  return <h4 className={className}>{text}</h4>
}

/** Uma seção do livro em texto corrido, selecionável e com os destaques. */
export const TextSection = memo(function TextSection({
  index,
  content,
  annotations,
  onShowPage,
  className = '',
  style,
  inert,
}: TextSectionProps) {
  const root = useRef<HTMLDivElement>(null)
  const { blocks, pages } = content
  const marks = marksByPage(content, annotations)

  // Refeito a cada desenho, porque um destaque novo troca os elementos.
  useLayoutEffect(() => {
    const layers = new Map<number, PageTextLayer>()
    for (const run of root.current!.querySelectorAll<HTMLElement>('[data-o]:not([data-figure])')) {
      const page = Number(run.dataset.p)
      let layer = layers.get(page)
      if (!layer) {
        layer = { page, text: pages.get(page)!.text, runs: [], starts: [] }
        layers.set(page, layer)
      }
      layer.runs.push(run)
      layer.starts.push(Number(run.dataset.o))
    }
    return registerTextPages(root.current!, [...layers.values()])
  })

  return (
    <div ref={root} data-section={index} inert={inert} className={`flow ${className}`} style={style}>
      {blocks.length === 0 && <p className="flow-note">Não há texto nesta parte do livro.</p>}
      {blocks.map((block) => (
        <Block
          key={
            block.kind === 'figure'
              ? `figure-${block.page}`
              : `${block.pieces[0]!.page}-${block.pieces[0]!.start}`
          }
          block={block}
          marks={marks}
          onShowPage={onShowPage}
        />
      ))}
    </div>
  )
})
