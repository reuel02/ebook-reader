import type { TextPoint } from '@/data/schema'

/** Trecho do modo texto na tela e o que ele representa no texto canônico. */
interface FlowRun extends TextPoint {
  element: HTMLElement
  length: number
}

/** Trechos e figuras de uma seção, na ordem da leitura. */
export function flowRuns(root: HTMLElement): FlowRun[] {
  return [...root.querySelectorAll<HTMLElement>('[data-o]')].map((element) => ({
    element,
    page: Number(element.dataset.p),
    offset: Number(element.dataset.o),
    length: element.dataset.figure ? 0 : element.textContent.length,
  }))
}

function rectAt({ element, length }: FlowRun, at: number): DOMRect {
  const node = element.firstChild
  if (length > 0 && node instanceof Text) {
    const text = node.data
    let i = Math.min(at, length - 1)
    // Um espaço em fim de linha não ocupa lugar; vale a letra seguinte.
    while (i < length - 1 && /\s/.test(text[i]!)) i++
    const range = document.createRange()
    range.setStart(node, i)
    range.setEnd(node, i + 1)
    const rect = range.getClientRects()[0]
    if (rect) return rect
  }
  return element.getBoundingClientRect()
}

/** Retângulo do texto num ponto; se ele não está na tela (cabeçalho, hífen), do que vem depois. */
export function rectOfPoint(runs: readonly FlowRun[], point: TextPoint): DOMRect | undefined {
  let next: FlowRun | undefined
  for (const run of runs) {
    const isAfter = run.page - point.page || run.offset - point.offset
    if (isAfter <= 0) {
      if (run.page === point.page && point.offset < run.offset + Math.max(1, run.length)) {
        return rectAt(run, point.offset - run.offset)
      }
    } else if (!next || (run.page - next.page || run.offset - next.offset) < 0) next = run
  }
  if (next) return rectAt(next, 0)
  const last = runs.at(-1)
  return last && rectAt(last, last.length - 1)
}

/**
 * Primeiro ponto que não fica antes da tela. `isBefore` diz se um retângulo já
 * passou; como a leitura só anda para a frente, dá para buscar pela metade.
 */
export function firstPoint(
  runs: readonly FlowRun[],
  isBefore: (rect: DOMRect) => boolean,
): TextPoint | undefined {
  const search = (count: number, passed: (i: number) => boolean) => {
    let low = 0
    let high = count
    while (low < high) {
      const middle = (low + high) >> 1
      if (passed(middle)) low = middle + 1
      else high = middle
    }
    return low
  }
  const index = search(runs.length, (i) => isBefore(rectAt(runs[i]!, runs[i]!.length - 1)))
  const run = runs[index]
  if (!run) return undefined
  const at = search(run.length, (i) => isBefore(rectAt(run, i)))
  return { page: run.page, offset: run.offset + Math.min(at, Math.max(0, run.length - 1)) }
}
