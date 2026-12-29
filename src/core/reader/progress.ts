import type { BookStatus } from '@/data/schema'

export function percentRead(page: number, pageCount: number): number {
  if (pageCount <= 1) return 100
  return Math.round(((Math.min(page, pageCount) - 1) / (pageCount - 1)) * 100)
}

/**
 * Novo status ao passar de uma página para outra. Só conclui quem chega ao fim
 * lendo: saltar para a última página pela barra não conta.
 */
export function statusAfterMove(
  status: BookStatus,
  from: number,
  to: number,
  pageCount: number,
): BookStatus {
  if (status === 'finished') return status
  if (to === pageCount && from >= pageCount - 2) return 'finished'
  return 'reading'
}
