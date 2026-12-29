import { findFurniture } from './furniture'
import { hyphenAction, type Vocabulary } from './hyphen'
import type { Line, PageLines } from './lines'
import { bodySize, measureRegion, type Region } from './metrics'

type BlockKind = 'paragraph' | 'heading' | 'note'

interface LineBlock {
  kind: BlockKind
  level: 1 | 2 | 3
  isCentered: boolean
  lines: Line[]
  region: Region
}

/** Pedaço contínuo do texto canônico de uma página, mostrado sem alteração. */
export interface Piece {
  page: number
  start: number
  text: string
  /** Precisa de um espaço antes, que não existe no texto canônico. */
  spaceBefore: boolean
}

export interface TextBlock {
  kind: BlockKind
  level: 1 | 2 | 3
  isCentered: boolean
  pieces: Piece[]
}

/** Página que só tem imagem: no lugar dela, o modo texto mostra um aviso. */
export interface FigureBlock {
  kind: 'figure'
  page: number
}

export type FlowBlock = TextBlock | FigureBlock

const SENTENCE_END = /[.!?…:;]["”’»)\]]*\d{0,3}$/
const BULLET = /^[•▪◦‣●■*·](?=\s|\p{L})/u
/** "2.3 Título", com maiúscula e sem ponto final. */
const NUMBERED = /^\d+(?:\.\d+)+\.?\s+\p{Lu}/u
/** Pontilhado entre o título e a página, num sumário impresso. */
const LEADER = /(?:\s*[.·…]){5,}\s*/
const LEADER_LINE = new RegExp(`${LEADER.source}[\\divxlc]+$`, 'i')
const CHAPTER_WORD =
  /^(cap[íi]tulo|parte|livro|pr[óo]logo|ep[íi]logo|pref[áa]cio|posf[áa]cio|introdu[çc][ãa]o|ap[êe]ndice|chapter|part|prologue|epilogue)\b/i

const isSameSize = (a: Line, b: Line) => Math.abs(a.size - b.size) <= Math.max(a.size, b.size) * 0.12
const isIndented = (line: Line, region: Region) => line.x0 - region.left > line.size * 0.6

function isShort(line: Line, region: Region): boolean {
  const width = region.right - region.left
  return region.right - line.x1 > width * (region.isRagged ? 0.2 : 0.05)
}

function startsParagraph(block: LineBlock, line: Line, region: Region): boolean {
  const previous = block.lines.at(-1)!

  const gap = line.y - previous.y
  if (gap > Math.max(region.spacing, line.size) * 1.4) return true
  // Nenhuma linha do meio de um parágrafo sobra tanto espaço.
  if (region.right - previous.x1 > (region.right - region.left) * 0.3) return true
  if (BULLET.test(line.text) || LEADER_LINE.test(previous.text)) return true
  const endsSentence = SENTENCE_END.test(previous.text)
  const shift = (line.x0 - previous.x0) / line.size
  if (shift > 0.6) {
    // Item de lista: da segunda linha em diante o texto fica mais para dentro.
    const isHanging =
      block.lines.length === 1 && (BULLET.test(previous.text) || !endsSentence)
    return !isHanging || isShort(previous, region)
  }
  if (!endsSentence) return isShort(previous, region) && shift < -0.6 && block.lines.length > 1
  return (
    isShort(previous, region) ||
    /^[—–]/.test(line.text) ||
    (shift < -0.6 && block.lines.length > 1) ||
    (isIndented(line, region) && region.usesIndent)
  )
}

/** Divide a página em colunas: uma linha que volta para cima abre outra. */
function splitRegions(lines: readonly Line[]): Line[][] {
  const regions: Line[][] = []
  let current: Line[] = []
  for (const line of lines) {
    const previous = current.at(-1)
    if (previous && line.y < previous.y - line.size * 2) {
      regions.push(current)
      current = []
    }
    current.push(line)
  }
  if (current.length > 0) regions.push(current)
  return regions
}

function headingLevel(line: Line, body: number): 1 | 2 | 3 | null {
  if (line.size >= body * 1.6) return 1
  if (line.size >= body * 1.3) return 2
  if (line.size >= body * 1.13) return 3
  return null
}

function isCenteredIn(line: Line, region: Region): boolean {
  const before = line.x0 - region.left
  const after = region.right - line.x1
  return before > line.size * 2 && Math.abs(before - after) < line.size * 2.5
}

export interface PageBlocks {
  page: number
  blocks: LineBlock[]
  isFigure?: boolean
}

/** Parágrafos e títulos de uma página, sem cabeçalho, rodapé e número. */
export function analyzePage(page: PageLines, neighbours: readonly PageLines[]): PageBlocks {
  const furniture = findFurniture(page, neighbours)
  const lines = page.lines.filter((l) => !furniture.has(l))
  if (lines.length === 0) return { page: page.page, blocks: [] }
  const around = [page, ...neighbours].filter((p) => p.lines.length > 0)
  const body = bodySize(around.flatMap((p) => p.lines))
  // Uma página tomada por um só parágrafo não mostra se o livro usa recuo; as vizinhas, sim.
  const usesIndent = around.some((p) => measureRegion(p.lines, body).usesIndent)

  const blocks: LineBlock[] = []
  for (const regionLines of splitRegions(lines)) {
    const region = { ...measureRegion(regionLines, body), usesIndent }
    let previous: Line | undefined
    for (const line of regionLines) {
      const level = headingLevel(line, body)
      const last = blocks.at(-1)
      const joins =
        previous !== undefined &&
        last !== undefined &&
        isSameSize(previous, line) &&
        (level
          ? last.kind === 'heading' && line.y - previous.y < line.size * 1.9
          : last.kind === 'paragraph' && !startsParagraph(last, line, region))
      if (joins) last.lines.push(line)
      else {
        blocks.push({
          kind: level ? 'heading' : 'paragraph',
          level: level ?? 3,
          isCentered: false,
          lines: [line],
          region,
        })
      }
      previous = line
    }
  }

  // Um parágrafo pode passar de uma coluna para a outra.
  for (let i = blocks.length - 1; i > 0; i--) {
    if (blocks[i]!.region !== blocks[i - 1]!.region && continues(blocks[i - 1]!, blocks[i]!)) {
      blocks[i - 1]!.lines.push(...blocks[i]!.lines)
      blocks.splice(i, 1)
    }
  }

  for (const block of blocks) {
    block.isCentered = block.lines.every((l) => isCenteredIn(l, block.region))
  }
  mergeDropCaps(blocks)
  for (const block of blocks) promoteHeading(block)
  // Letra miúda no fim da página é nota de rodapé.
  for (let i = blocks.length - 1; i > 0; i--) {
    const block = blocks[i]!
    if (block.kind !== 'paragraph' || block.lines[0]!.size > body * 0.92) break
    block.kind = 'note'
  }
  return { page: page.page, blocks }
}

/** A letra grande que abre o capítulo volta para a primeira palavra. */
function mergeDropCaps(blocks: LineBlock[]) {
  for (let i = blocks.length - 2; i >= 0; i--) {
    const block = blocks[i]!
    const next = blocks[i + 1]!
    const isCap =
      block.kind === 'heading' &&
      block.lines.length === 1 &&
      /^\p{Lu}$/u.test(block.lines[0]!.text) &&
      next.kind === 'paragraph' &&
      /^\p{L}/u.test(next.lines[0]!.text)
    if (!isCap) continue
    next.lines.unshift(block.lines[0]!)
    next.isCentered = false
    blocks.splice(i, 1)
  }
}

/** Títulos do mesmo tamanho do texto: em maiúsculas ou com nome de capítulo. */
function promoteHeading(block: LineBlock) {
  if (block.kind !== 'paragraph' || block.lines.length > 2) return
  const text = block.lines.map((l) => l.text).join(' ')
  if (text.length > 80 || SENTENCE_END.test(text)) return
  const letters = text.replace(/[^\p{L}]/gu, '')
  const isUpper = letters.length >= 3 && letters === letters.toUpperCase()
  if (isUpper || NUMBERED.test(text) || (CHAPTER_WORD.test(text) && text.length < 40)) block.kind = 'heading'
}

/** O bloco `next`, em outra página ou coluna, continua o parágrafo `block`? */
function continues(block: LineBlock, next: LineBlock): boolean {
  if (block.kind !== 'paragraph' || next.kind !== 'paragraph') return false
  const last = block.lines.at(-1)!
  const first = next.lines[0]!
  if (!isSameSize(last, first)) return false
  if (/\p{L}[-‐\u00AD]$/u.test(last.text)) return true
  if (/^\p{Ll}/u.test(first.text)) return true
  if (block.isCentered || next.isCentered || isIndented(first, next.region)) return false
  if (!SENTENCE_END.test(last.text)) return !isShort(last, block.region)
  // Linha cheia que termina em ponto: só o recuo diz se o próximo é outro parágrafo.
  return !isShort(last, block.region) && (block.region.usesIndent || next.region.usesIndent)
}

const lastText = (page: PageBlocks) => page.blocks.findLast((b) => b.kind !== 'note')

/** A página começa no meio de um parágrafo da anterior? */
export function pageContinues(previous: PageBlocks | undefined, page: PageBlocks): boolean {
  const block = previous && lastText(previous)
  const next = page.blocks[0]
  return block !== undefined && next !== undefined && continues(block, next)
}

/** Une páginas seguidas em blocos corridos. */
export function joinPages(
  pages: readonly PageBlocks[],
  texts: ReadonlyMap<number, string>,
  vocabulary: Vocabulary,
): FlowBlock[] {
  const joined: (LineBlock | FigureBlock)[] = []
  let before: PageBlocks | undefined
  for (const page of pages) {
    if (page.isFigure) joined.push({ kind: 'figure', page: page.page })
    const [first, ...rest] = page.blocks
    if (!first) continue
    // Notas e figuras do meio do caminho ficam depois do parágrafo completo.
    const open = joined.findLastIndex((b) => b.kind === 'paragraph' || b.kind === 'heading')
    const block = joined[open]
    if (block && block.kind !== 'figure' && pageContinues(before, page)) {
      joined[open] = { ...block, lines: [...block.lines, ...first.lines] }
    } else joined.push(first)
    joined.push(...rest)
    before = page
  }
  return joined.map((block) =>
    block.kind === 'figure'
      ? block
      : {
          kind: block.kind,
          level: block.level,
          isCentered: block.isCentered,
          pieces: toPieces(block.lines, texts, vocabulary),
        },
  )
}

/**
 * Junta as linhas em pedaços do texto canônico. Entre linhas vizinhas o "\n"
 * já funciona como espaço em HTML; só hífens e saltos abrem outro pedaço.
 */
function toPieces(
  lines: readonly Line[],
  texts: ReadonlyMap<number, string>,
  vocabulary: Vocabulary,
): Piece[] {
  const spans: { page: number; start: number; end: number; spaceBefore: boolean }[] = []
  lines.forEach((line, i) => {
    const previous = lines[i - 1]
    const span = spans.at(-1)
    if (!previous || !span) {
      spans.push({ page: line.page, start: line.start, end: line.end, spaceBefore: false })
      return
    }
    const action = hyphenAction(previous.text, line.text, vocabulary)
    if (action === 'drop') span.end--
    const isDropCap = i === 1 && previous.text.length === 1 && previous.size > line.size * 1.5
    const between = texts.get(line.page)!.slice(span.end, line.start)
    const isAdjacent =
      line.page === span.page && line.start >= span.end && /^\s+$/.test(between)
    if (action === null && !isDropCap && isAdjacent) span.end = line.end
    else {
      spans.push({
        page: line.page,
        start: line.start,
        end: line.end,
        spaceBefore: action === null && !isDropCap,
      })
    }
  })
  return spans.flatMap(({ page, start, end, spaceBefore }) => {
    const text = texts.get(page)!.slice(start, end)
    const leader = LEADER.exec(text)
    const after = leader ? leader.index + leader[0].length : text.length
    if (!leader || leader.index === 0 || after === text.length) {
      return [{ page, start, text, spaceBefore }]
    }
    return [
      { page, start, text: text.slice(0, leader.index), spaceBefore },
      { page, start: start + after, text: text.slice(after), spaceBefore: true },
    ]
  })
}

/** Texto corrido de um bloco, como aparece na tela. */
export const blockText = (block: TextBlock) =>
  block.pieces
    .map((p) => (p.spaceBefore ? ' ' : '') + p.text)
    .join('')
    .replace(/\s+/g, ' ')
