import type { TextAnchor, TextPoint } from '@/data/schema'
import { EXTRACTION_VERSION } from './pageText'

/** Caracteres guardados antes e depois do trecho, para reencontrá-lo. */
const CONTEXT = 40

/**
 * Cria a âncora de um trecho, sem os espaços das pontas. `texts` traz o texto
 * canônico de todas as páginas entre `start` e `end`. Devolve null se o trecho
 * só tiver espaços.
 */
export function buildAnchor(
  start: TextPoint,
  end: TextPoint,
  texts: ReadonlyMap<number, string>,
): TextAnchor | null {
  const from = { ...start }
  const to = { ...end }
  const text = (page: number) => texts.get(page) ?? ''
  const isBlank = (character: string | undefined) => !character || /\s/.test(character)

  while (from.page < to.page || (from.page === to.page && from.offset < to.offset)) {
    if (from.offset >= text(from.page).length) {
      from.page++
      from.offset = 0
    } else if (isBlank(text(from.page)[from.offset])) from.offset++
    else break
  }
  while (to.page > from.page || (to.page === from.page && to.offset > from.offset)) {
    if (to.offset <= 0) {
      to.page--
      to.offset = text(to.page).length
    } else if (isBlank(text(to.page)[to.offset - 1])) to.offset--
    else break
  }
  if (from.page > to.page || (from.page === to.page && from.offset >= to.offset)) return null

  const parts: string[] = []
  for (let page = from.page; page <= to.page; page++) {
    parts.push(
      text(page).slice(
        page === from.page ? from.offset : 0,
        page === to.page ? to.offset : undefined,
      ),
    )
  }
  return {
    start: from,
    end: to,
    quote: parts.join('\n'),
    before: text(from.page).slice(Math.max(0, from.offset - CONTEXT), from.offset),
    after: text(to.page).slice(to.offset, to.offset + CONTEXT),
    extractionVersion: EXTRACTION_VERSION,
  }
}

/** Parte da âncora que fica numa página, como intervalo no texto canônico dela. */
export function anchorRangeOnPage(
  anchor: TextAnchor,
  page: number,
  text: string,
): [number, number] | null {
  const { start, end } = anchor
  if (page < start.page || page > end.page) return null
  // Trechos que atravessam páginas confiam na posição: o texto de uma só não basta para conferir.
  if (start.page !== end.page) {
    const from = page === start.page ? start.offset : 0
    const to = page === end.page ? Math.min(end.offset, text.length) : text.length
    return from < to ? [from, to] : null
  }
  if (text.slice(start.offset, end.offset) === anchor.quote) return [start.offset, end.offset]
  return findQuote(anchor, text)
}

interface CompactText {
  text: string
  /** Posição original de cada caractere mantido. */
  positions: number[]
}

function compact(source: string): CompactText {
  let text = ''
  const positions: number[] = []
  for (let i = 0; i < source.length; i++) {
    if (/\s/.test(source[i]!)) continue
    text += source[i]
    positions.push(i)
  }
  return { text, positions }
}

function commonLength(a: string, b: string, fromEnd: boolean): number {
  const max = Math.min(a.length, b.length)
  let n = 0
  while (n < max) {
    const same = fromEnd ? a[a.length - 1 - n] === b[b.length - 1 - n] : a[n] === b[n]
    if (!same) break
    n++
  }
  return n
}

/**
 * Procura o trecho quando a extração mudou. Ignora espaços e quebras de linha;
 * se ele se repete na página, vale a ocorrência com o contexto mais parecido e,
 * no empate, a mais próxima da posição antiga.
 */
function findQuote(anchor: TextAnchor, source: string): [number, number] | null {
  const page = compact(source)
  const quote = compact(anchor.quote).text
  const before = compact(anchor.before).text
  const after = compact(anchor.after).text
  if (!quote) return null

  let best: { range: [number, number]; score: number; distance: number } | null = null
  for (let i = page.text.indexOf(quote); i >= 0; i = page.text.indexOf(quote, i + 1)) {
    const start = page.positions[i]!
    const stop = i + quote.length
    const score =
      commonLength(page.text.slice(Math.max(0, i - before.length), i), before, true) +
      commonLength(page.text.slice(stop, stop + after.length), after, false)
    const distance = Math.abs(start - anchor.start.offset)
    if (!best || score > best.score || (score === best.score && distance < best.distance)) {
      best = { range: [start, page.positions[stop - 1]! + 1], score, distance }
    }
  }
  return best?.range ?? null
}
