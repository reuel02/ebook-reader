/**
 * Texto canônico de uma página: a base de todas as âncoras.
 *
 * É a concatenação dos trechos na ordem em que o PDF.js os entrega, com "\n"
 * onde ele indica fim de linha. Não corrige nada: junção de parágrafos,
 * hifenização e limpeza ficam numa camada acima, que aponta de volta para cá.
 *
 * Se esta regra mudar, ou se uma atualização do PDF.js mudar o texto, aumente
 * EXTRACTION_VERSION: as âncoras antigas passam a ser reencontradas pelo trecho.
 */
export const EXTRACTION_VERSION = 1

export interface TextRun {
  str: string
  hasEOL: boolean
}

export interface PageTextIndex {
  text: string
  /** Posição, no texto, do início de cada trecho recebido. */
  starts: number[]
}

export function buildPageText(runs: readonly TextRun[]): PageTextIndex {
  const starts: number[] = []
  let text = ''
  for (const run of runs) {
    starts.push(text.length)
    text += run.str
    if (run.hasEOL) text += '\n'
  }
  return { text, starts }
}

/**
 * Posição do primeiro trecho visível a partir da altura `y` da página.
 * `bottoms[i]` é a base do trecho i, de 0 (topo da página) a 1.
 * Devolve null quando não há texto dali em diante.
 */
export function offsetAtY(
  runs: readonly TextRun[],
  index: PageTextIndex,
  bottoms: readonly number[],
  y: number,
): number | null {
  for (let i = 0; i < runs.length; i++) {
    if (runs[i]!.str.trim() && bottoms[i]! >= y) return index.starts[i]!
  }
  return null
}

/** Índice do trecho que contém uma posição do texto; -1 se não houver trechos. */
export function runAtOffset(index: PageTextIndex, offset: number): number {
  return index.starts.findLastIndex((start) => start <= offset)
}
