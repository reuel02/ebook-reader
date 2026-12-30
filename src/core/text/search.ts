import { readableQuote } from '@/core/annotations/list'

/** Texto preparado para busca, com o caminho de volta ao texto canônico. */
export interface FoldedText {
  text: string
  /** Posição original de cada caractere mantido. */
  positions: number[]
}

const HYPHENS = /[-\u00ad\u2010\u2011]/
const DIACRITIC = /\p{Diacritic}/u
/** Aspas e apóstrofos tipográficos valem como os do teclado. */
const QUOTES: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"' }

// Um livro tem milhões de letras, mas poucas diferentes.
const folded = new Map<string, string>()

function foldCharacter(character: string): string {
  let plain = folded.get(character)
  if (plain === undefined) {
    // Alguns PDFs trazem o acento solto, ao lado da letra: ele também some.
    plain = DIACRITIC.test(character)
      ? ''
      : (QUOTES[character] ?? character)
          .normalize('NFKD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase()
    folded.set(character, plain)
  }
  return plain
}

/**
 * Iguala o que não importa para quem procura: maiúsculas, acentos, espaços e
 * quebras de linha. Hifens somem, para achar palavras partidas no fim da linha
 * ("meni-\nno") sem precisar adivinhar quais hifens são da própria palavra.
 */
export function foldText(source: string): FoldedText {
  let text = ''
  const positions: number[] = []
  const isLetter = (character: string | undefined) => !!character && /\p{L}/u.test(character)
  for (let i = 0; i < source.length; i++) {
    const character = source[i]!
    if (HYPHENS.test(character) && isLetter(source[i - 1])) {
      // Some também a quebra de linha que vem depois, se a palavra continua.
      const rest = /^\s*\n\s*/.exec(source.slice(i + 1, i + 12))?.[0].length ?? 0
      if (rest > 0 && isLetter(source[i + 1 + rest])) i += rest
      continue
    }
    if (/\s/.test(character)) {
      if (text && !text.endsWith(' ')) {
        text += ' '
        positions.push(i)
      }
      continue
    }
    const plain = foldCharacter(character)
    for (let unit = 0; unit < plain.length; unit++) positions.push(i)
    text += plain
  }
  return { text, positions }
}

export const foldQuery = (query: string) => foldText(query).text.trim()

/** Intervalos do texto canônico em que a busca aparece. */
export function findAll({ text, positions }: FoldedText, query: string): [number, number][] {
  if (!query) return []
  const found: [number, number][] = []
  for (let i = text.indexOf(query); i >= 0; i = text.indexOf(query, i + query.length)) {
    found.push([positions[i]!, positions[i + query.length - 1]! + 1])
  }
  return found
}

export interface Snippet {
  before: string
  match: string
  after: string
}

const BEFORE = 50
const AFTER = 90

/** O trecho achado com um pouco do que há em volta, sem cortar palavras. */
export function snippetOf(source: string, [from, to]: [number, number]): Snippet {
  const start = Math.max(0, from - BEFORE)
  const end = Math.min(source.length, to + AFTER)
  // Marcas que não existem em livros guardam o lugar do trecho durante a limpeza.
  const marked = `${source.slice(start, from)}\u0001${source.slice(from, to)}\u0002${source.slice(to, end)}`
  const [before = '', rest = ''] = readableQuote(marked).split('\u0001')
  const [match = '', after = ''] = rest.split('\u0002')
  return {
    before: start > 0 ? `…${before.replace(/^\S*\s/, '')}` : before,
    match,
    after: end < source.length ? `${after.replace(/\s\S*$/, '')}…` : after,
  }
}
