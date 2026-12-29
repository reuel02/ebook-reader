import type { Line } from './lines'

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]!
}

/** Tamanho de letra do texto corrido: o que cobre mais caracteres. */
export function bodySize(lines: readonly Line[]): number {
  const weights = new Map<number, number>()
  for (const { size, text } of lines) {
    const key = Math.round(size * 2) / 2
    weights.set(key, (weights.get(key) ?? 0) + text.length)
  }
  let best = 0
  let weight = -1
  for (const [size, w] of weights) if (w > weight) [best, weight] = [size, w]
  return best
}

/** Distância normal entre duas linhas seguidas. */
export function lineSpacing(lines: readonly Line[]): number {
  const gaps: number[] = []
  for (let i = 1; i < lines.length; i++) {
    const gap = lines[i]!.y - lines[i - 1]!.y
    if (gap > lines[i]!.size * 0.7 && gap < lines[i]!.size * 3) gaps.push(gap)
  }
  if (gaps.length > 0) return median(gaps)
  return (lines[0]?.size ?? 10) * 1.3
}

/** Bloco de linhas que descem em sequência: uma coluna ou a página inteira. */
export interface Region {
  left: number
  right: number
  spacing: number
  /** Margem direita irregular (texto não justificado). */
  isRagged: boolean
  /** Os parágrafos deste texto começam com recuo. */
  usesIndent: boolean
}

export function measureRegion(lines: readonly Line[], body: number): Region {
  const main = lines.filter((l) => Math.abs(l.size - body) < body * 0.12)
  const used = main.length > 0 ? main : lines
  const buckets = new Map<number, number>()
  for (const line of used) {
    const key = Math.round(line.x0 / 2)
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  // A margem é o início mais comum; no empate, o mais à esquerda.
  const [key] = [...buckets].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!
  const left = Math.min(...used.filter((l) => Math.round(l.x0 / 2) === key).map((l) => l.x0))
  const ends = used.map((l) => l.x1).sort((a, b) => a - b)
  const right = ends[Math.min(ends.length - 1, Math.floor(ends.length * 0.9))]!
  const nearRight = ends.filter((x) => right - x < (right - left) * 0.015).length
  return {
    left,
    right,
    spacing: lineSpacing(lines),
    isRagged: nearRight < ends.length * 0.45,
    usesIndent: used.some((l) => l.x0 - left > body * 0.6 && l.x0 - left < body * 4),
  }
}
