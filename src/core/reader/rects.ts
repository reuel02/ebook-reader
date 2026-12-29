export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * Junta os retângulos vizinhos da mesma linha. O PDF divide a linha em vários
 * pedaços; sem isto o destaque ficaria com falhas entre as palavras.
 */
export function mergeLineRects(rects: readonly Rect[]): Rect[] {
  const merged: Rect[] = []
  for (const rect of rects) {
    const height = rect.bottom - rect.top
    if (height <= 0 || rect.right <= rect.left) continue
    const last = merged.at(-1)
    if (last) {
      const overlap = Math.min(last.bottom, rect.bottom) - Math.max(last.top, rect.top)
      const smallest = Math.min(last.bottom - last.top, height)
      const gap = Math.max(rect.left - last.right, last.left - rect.right)
      // Um vão maior que a altura da linha é outra coluna.
      if (overlap > smallest * 0.5 && gap < height) {
        last.left = Math.min(last.left, rect.left)
        last.top = Math.min(last.top, rect.top)
        last.right = Math.max(last.right, rect.right)
        last.bottom = Math.max(last.bottom, rect.bottom)
        continue
      }
    }
    merged.push({ ...rect })
  }
  return merged
}
