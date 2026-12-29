import type { CSSProperties } from 'react'
import type { Area } from '@/core/reader/layout'
import { clampTextSize, getPrefs, setPrefs, type Prefs } from '@/features/settings/prefs'

const FONTS = { serif: 'var(--font-serif)', sans: 'var(--font-sans)' }
const LEADING = { tight: 1.4, normal: 1.6, loose: 1.85 }
/** Respiro lateral, em pixels, e largura máxima da linha, em tamanhos de letra. */
const MARGINS = {
  narrow: { padding: 14, maxLine: 44 },
  medium: { padding: 24, maxLine: 36 },
  wide: { padding: 40, maxLine: 28 },
}

export type TextPrefs = Pick<Prefs, 'textFont' | 'textSize' | 'textSpacing' | 'textMargins'>

export interface TextLayout {
  /** Largura da coluna de texto. */
  width: number
  style: CSSProperties
  /** Muda sempre que as linhas podem quebrar em outro lugar. */
  key: string
}

export function textLayout(prefs: TextPrefs, area: Area): TextLayout {
  const { textFont, textSize, textSpacing, textMargins } = prefs
  const { padding, maxLine } = MARGINS[textMargins]
  const width = Math.floor(Math.min(area.width - padding * 2, maxLine * textSize))
  return {
    width,
    style: {
      '--flow-font': FONTS[textFont],
      '--flow-size': `${textSize}px`,
      '--flow-leading': LEADING[textSpacing],
    } as CSSProperties,
    key: [textFont, textSize, textSpacing, width, area.width, area.height].join(),
  }
}

/** Pinça no modo texto: muda o tamanho da letra. */
export function scaleText(scale: number): void {
  setPrefs({ textSize: clampTextSize(Math.round(getPrefs().textSize * scale)) })
}
