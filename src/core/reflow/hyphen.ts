/** Pronomes que o português liga ao verbo com hífen. */
const CLITICS = new Set(
  'se me te lhe lhes nos vos lo la los las no na nas o a os as'.split(' '),
)

const words = /\p{L}+(?:-\p{L}+)*/gu

export type Vocabulary = ReadonlySet<string>

/**
 * Palavras inteiras das linhas. As partidas por hífen ficam de fora: "meni-/no"
 * não pode fazer "meni" passar por palavra.
 */
export function buildVocabulary(pages: Iterable<readonly string[]>): Vocabulary {
  const vocabulary = new Set<string>()
  for (const lines of pages) {
    let isBroken = false
    for (const line of lines) {
      const text = (isBroken ? line.replace(/^[-‐]?\p{L}+/u, '') : line).replace(
        /\p{L}+(?:-\p{L}+)*[-‐\u00AD]$/u,
        '',
      )
      isBroken = /\p{L}[-‐\u00AD]$/u.test(line)
      for (const [word] of text.matchAll(words)) vocabulary.add(word.toLowerCase())
    }
  }
  return vocabulary
}

/**
 * Como unir duas linhas quando a primeira termina em hífen: `drop` tira o hífen
 * (palavra partida), `keep` o mantém (palavra composta, "tornou-se") e `null`
 * quer dizer que o hífen não divide uma palavra.
 */
export function hyphenAction(
  before: string,
  after: string,
  vocabulary: Vocabulary,
): 'drop' | 'keep' | null {
  if (before.endsWith('\u00AD')) return 'drop'
  const head = /(\p{L}+(?:-\p{L}+)*)[-‐]$/u.exec(before)?.[1]?.toLowerCase()
  if (!head) return null
  // Regra do português: o hífen de uma palavra composta se repete na linha de baixo.
  if (/^[-‐]\p{L}/u.test(after)) return 'drop'
  const tail = /^\p{L}+/u.exec(after)?.[0]
  if (!tail) return null
  // "Anglo-Saxão": maiúscula depois do hífen não é sílaba.
  if (tail[0] !== tail[0]!.toLowerCase()) return 'keep'
  if (vocabulary.has(head + tail)) return 'drop'
  if (vocabulary.has(`${head}-${tail}`)) return 'keep'
  const stem = head.split('-').at(-1)!
  if (stem.length >= 3) {
    if (CLITICS.has(tail) && vocabulary.has(stem)) return 'keep'
    // "fazê-lo", "encontrá-la": o verbo acentuado só existe com o pronome.
    if (/[áêô]$/.test(stem) && /^l[oa]s?$/.test(tail)) return 'keep'
  }
  return 'drop'
}
