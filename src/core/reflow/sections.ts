import type { TextPoint } from '@/data/schema'
import { analyzePage, joinPages, pageContinues, type FlowBlock, type PageBlocks } from './blocks'
import { buildVocabulary } from './hyphen'
import type { PageLines } from './lines'

/** Páginas vizinhas examinadas para reconhecer cabeçalhos e rodapés. */
export const CONTEXT_PAGES = 3
/** Até quantas páginas um parágrafo pode avançar sobre a seção seguinte. */
const MAX_CARRY = 3

export interface Section {
  first: number
  last: number
  isChapter: boolean
}

/**
 * Divide o livro em seções de leitura: começam nos capítulos e têm no máximo
 * `max` páginas, para montar só um pedaço do livro por vez.
 */
export function planSections(
  pageCount: number,
  chapterPages: readonly number[],
  max: number,
): Section[] {
  const chapters = new Set(chapterPages)
  const sections: Section[] = []
  for (let page = 1; page <= pageCount; page++) {
    const current = sections.at(-1)
    const isChapter = page === 1 || chapters.has(page)
    if (!current || isChapter || page - current.first >= max) {
      sections.push({ first: page, last: page, isChapter })
    } else current.last = page
  }
  return sections
}

/** Páginas que precisam estar lidas para montar uma seção. */
export function pagesNeeded({ first, last }: Section, pageCount: number): [number, number] {
  return [
    Math.max(1, first - 1 - CONTEXT_PAGES),
    Math.min(pageCount, last + MAX_CARRY + CONTEXT_PAGES),
  ]
}

type Analyze = (page: number) => PageBlocks

function makeAnalyzer(pages: ReadonlyMap<number, PageLines>): Analyze {
  const cache = new Map<number, PageBlocks>()
  return (n) => {
    let result = cache.get(n)
    if (!result) {
      const page = pages.get(n)
      const neighbours: PageLines[] = []
      for (let d = 1; d <= CONTEXT_PAGES; d++) {
        for (const other of [pages.get(n - d), pages.get(n + d)]) if (other) neighbours.push(other)
      }
      result = page
        ? { ...analyzePage(page, neighbours), isFigure: page.isFigure }
        : { page: n, blocks: [] }
      cache.set(n, result)
    }
    return result
  }
}

/**
 * Onde a seção começa de fato. O capítulo pode começar no meio da página, e um
 * parágrafo que vem da seção anterior termina nela.
 */
function startOf(section: Section, pageCount: number, analyze: Analyze) {
  const { first, isChapter } = section
  if (first === 1) return { page: 1, block: 0 }
  if (isChapter) {
    const heading = analyze(first).blocks.findIndex((b) => b.kind === 'heading')
    if (heading >= 0) return { page: first, block: heading }
  }
  let page = first
  let previous = analyze(first - 1)
  for (; page < first + MAX_CARRY && page <= pageCount; page++) {
    const current = analyze(page)
    if (!pageContinues(previous, current)) break
    if (current.blocks.filter((b) => b.kind !== 'note').length > 1) return { page, block: 1 }
    previous = current
  }
  return { page, block: 0 }
}

const wordsOf = (pages: Iterable<PageLines>) =>
  buildVocabulary([...pages].map((p) => p.lines.map((l) => l.text)))

const textsOf = (pages: ReadonlyMap<number, PageLines>) =>
  new Map([...pages].map(([n, page]) => [n, page.text]))

/** Monta uma seção. `pages` precisa conter o intervalo de `pagesNeeded`. */
export function buildSection(
  sections: readonly Section[],
  index: number,
  pageCount: number,
  pages: ReadonlyMap<number, PageLines>,
): FlowBlock[] {
  const analyze = makeAnalyzer(pages)
  const start = startOf(sections[index]!, pageCount, analyze)
  const next = sections[index + 1]
  const end = next ? startOf(next, pageCount, analyze) : { page: pageCount + 1, block: 0 }

  const own: PageBlocks[] = []
  for (let n = start.page; n <= Math.min(end.page, pageCount); n++) {
    const from = n === start.page ? start.block : 0
    const to = n === end.page ? end.block : undefined
    if (to === 0) break
    const page = analyze(n)
    own.push({ ...page, blocks: page.blocks.slice(from, to) })
  }
  return joinPages(own, textsOf(pages), wordsOf(pages.values()))
}

/**
 * Trecho como se lê, sem hífens de fim de linha nem o cabeçalho que fica entre
 * duas páginas. Usado nos destaques que atravessam páginas.
 */
export function readableRange(
  start: TextPoint,
  end: TextPoint,
  pages: ReadonlyMap<number, PageLines>,
): string {
  const analyze = makeAnalyzer(pages)
  const own: PageBlocks[] = []
  for (let n = start.page; n <= end.page; n++) own.push(analyze(n))
  const blocks = joinPages(own, textsOf(pages), wordsOf(pages.values()))
  return blocks
    .map((block) => {
      if (block.kind === 'figure') return ''
      return block.pieces
        .map(({ page, start: offset, text, spaceBefore }) => {
          const from = page < start.page ? text.length : page > start.page ? 0 : start.offset - offset
          const to = page > end.page ? 0 : page < end.page ? text.length : end.offset - offset
          const part = text.slice(Math.max(0, from), Math.max(0, to))
          return part && spaceBefore && from <= 0 ? ` ${part}` : part
        })
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
    })
    .filter(Boolean)
    .join('\n')
}
