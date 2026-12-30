import { EXTRACTION_VERSION } from '@/core/text/pageText'
import type { ReadingPosition } from '@/data/schema'
import type { ReadingPoint } from './viewTypes'

/** Ponto do livro em que uma posição gravada deve abrir. */
export function pointOf(position: ReadingPosition): ReadingPoint {
  const { page, y, textOffset, extractionVersion, mode } = position
  // No modo página vale a altura exata; no modo texto, a letra exata.
  const isUsable = mode === 'text' && extractionVersion === EXTRACTION_VERSION
  return { page, y, offset: (isUsable ? textOffset : null) ?? undefined }
}
