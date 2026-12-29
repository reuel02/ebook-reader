import type { Margins } from '@/data/schema'

export const NO_MARGINS: Margins = { left: 0, top: 0, right: 0, bottom: 0 }

/** Diferença de luminosidade que separa conteúdo de fundo. */
const CONTRAST = 32
/** Folga deixada em volta do conteúdo, como fração da página. */
const PADDING = 0.015

/**
 * Mede o espaço vazio em volta do conteúdo de uma página renderizada.
 * Devolve null para página em branco.
 */
export function measureMargins(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Margins | null {
  const luma = new Uint8Array(width * height)
  const histogram = new Uint32Array(256)
  for (let i = 0; i < luma.length; i++) {
    const p = i * 4
    const value = (rgba[p]! * 299 + rgba[p + 1]! * 587 + rgba[p + 2]! * 114) / 1000
    luma[i] = value
    histogram[luma[i]!]!++
  }
  const background = histogram.indexOf(Math.max(...histogram))

  const rows = new Uint32Array(height)
  const cols = new Uint32Array(width)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (Math.abs(luma[y * width + x]! - background) > CONTRAST) {
        rows[y]!++
        cols[x]!++
      }
    }
  }
  // Um pixel isolado é sujeira de digitalização, não conteúdo.
  const hasContent = (n: number) => n >= 2
  const top = rows.findIndex(hasContent)
  const left = cols.findIndex(hasContent)
  if (top < 0 || left < 0) return null
  return {
    left: left / width,
    top: top / height,
    right: (width - 1 - cols.findLastIndex(hasContent)) / width,
    bottom: (height - 1 - rows.findLastIndex(hasContent)) / height,
  }
}

const sides = ['left', 'top', 'right', 'bottom'] as const

function mapSides(fn: (side: (typeof sides)[number]) => number): Margins {
  return { left: fn('left'), top: fn('top'), right: fn('right'), bottom: fn('bottom') }
}

/**
 * Corte comum ao livro, a partir de algumas páginas. Ignora capas e imagens de
 * página inteira e tolera uma página fora do padrão.
 */
export function commonMargins(samples: (Margins | null)[]): Margins {
  const useful = samples.filter(
    (m): m is Margins => m !== null && sides.some((side) => m[side] > 0.02),
  )
  if (useful.length === 0) return NO_MARGINS
  const skip = useful.length >= 6 ? 1 : 0
  return mapSides((side) => useful.map((m) => m[side]).sort((a, b) => a - b)[skip]!)
}

/** Corte de uma página: o comum, desde que não esconda nada que ela tenha. */
export function marginsForPage(common: Margins, own: Margins | null | undefined): Margins {
  return mapSides((side) => {
    const margin = own ? Math.min(common[side], own[side]) : common[side]
    return Math.max(0, margin - PADDING)
  })
}
