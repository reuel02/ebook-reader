import type { TextPoint } from '@/data/schema'

/**
 * Mantém a seleção estável sobre a camada de texto. Sem isso, arrastar por uma
 * área vazia entre linhas seleciona a página inteira de uma vez.
 *
 * Técnica do TextLayerBuilder do PDF.js (Mozilla, licença Apache 2.0): enquanto
 * há seleção, um elemento não selecionável cobre o vazio, logo após o último
 * trecho selecionado.
 */
const layers = new Map<HTMLElement, HTMLElement>()
/** Textos selecionáveis na tela e o elemento em que cada um está. */
const pages = new Map<PageTextLayer, HTMLElement>()
let controller: AbortController | undefined

/** Camada de texto de uma página, ligada ao texto canônico dela. */
export interface PageTextLayer {
  page: number
  text: string
  /** Um elemento por trecho do texto canônico, na mesma ordem. */
  runs: HTMLElement[]
  /** Posição, no texto canônico, do início de cada trecho. */
  starts: number[]
}

/** Converte uma seleção da tela em posições no texto canônico. */
export function rangeToPoints(range: Range): { start: TextPoint; end: TextPoint } | null {
  const parts: { page: number; from: number; to: number }[] = []
  for (const [{ page, runs, starts }, root] of pages) {
    if (!range.intersectsNode(root)) continue
    let from = Infinity
    let to = 0
    runs.forEach((run, i) => {
      if (!run.isConnected || !range.intersectsNode(run)) return
      const length = run.textContent.length
      const begin = run.contains(range.startContainer) ? offsetInRun(run, range, 'start') : 0
      const finish = run.contains(range.endContainer) ? offsetInRun(run, range, 'end') : length
      if (finish <= begin) return
      // No modo texto as notas de rodapé mudam de lugar: a ordem na tela não é a da página.
      from = Math.min(from, starts[i]! + begin)
      to = Math.max(to, starts[i]! + finish)
    })
    if (from < to) parts.push({ page, from, to })
  }
  if (parts.length === 0) return null
  // Uma página pode estar dividida entre duas seções do modo texto.
  const first = parts.reduce((a, b) => (b.page - a.page || b.from - a.from) < 0 ? b : a)
  const last = parts.reduce((a, b) => (b.page - a.page || b.to - a.to) > 0 ? b : a)
  return {
    start: { page: first.page, offset: first.from },
    end: { page: last.page, offset: last.to },
  }
}

function offsetInRun(run: HTMLElement, range: Range, side: 'start' | 'end'): number {
  const node = side === 'start' ? range.startContainer : range.endContainer
  const offset = side === 'start' ? range.startOffset : range.endOffset
  if (node.nodeType === Node.TEXT_NODE) return offset
  // O limite está no elemento, não no texto: 0 é antes dele, qualquer outro é depois.
  return offset === 0 ? 0 : run.textContent.length
}

/** Registra os textos de um elemento que não precisa do ajuste acima (modo texto). */
export function registerTextPages(root: HTMLElement, layers: PageTextLayer[]): () => void {
  layers.forEach((layer) => pages.set(layer, root))
  return () => layers.forEach((layer) => pages.delete(layer))
}

export function registerTextLayer(layer: HTMLElement, content: PageTextLayer): () => void {
  pages.set(content, layer)
  const end = document.createElement('div')
  end.className = 'endOfContent'
  layer.append(end)
  layers.set(layer, end)
  if (!controller) listen()
  return () => {
    layers.delete(layer)
    pages.delete(content)
    if (layers.size === 0) {
      controller?.abort()
      controller = undefined
    }
  }
}

function reset(layer: HTMLElement, end: HTMLElement) {
  layer.append(end)
  end.style.width = ''
  end.style.height = ''
  end.style.userSelect = ''
  layer.classList.remove('selecting')
}

const resetAll = () => layers.forEach((end, layer) => reset(layer, end))

function listen() {
  controller = new AbortController()
  const { signal } = controller
  let isPointerDown = false
  let previous: Range | undefined

  document.addEventListener('pointerdown', () => (isPointerDown = true), { signal })
  document.addEventListener(
    'pointerup',
    () => {
      isPointerDown = false
      resetAll()
    },
    { signal },
  )
  document.addEventListener(
    'selectionchange',
    () => {
      const selection = document.getSelection()
      if (!selection || selection.rangeCount === 0) return resetAll()
      const range = selection.getRangeAt(0)

      for (const [layer, end] of layers) {
        const active = (!range.collapsed || isPointerDown) && range.intersectsNode(layer)
        if (active) layer.classList.add('selecting')
        else reset(layer, end)
      }
      if (range.collapsed) return

      const movesStart =
        previous !== undefined &&
        (range.compareBoundaryPoints(Range.END_TO_END, previous) === 0 ||
          range.compareBoundaryPoints(Range.START_TO_END, previous) === 0)
      previous = range.cloneRange()

      const node = movesStart ? range.startContainer : range.endContainer
      const run = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement)
      const layer = run?.closest<HTMLElement>('.textLayer')
      const end = layer && layers.get(layer)
      if (!run || !layer || !end || run === layer || run === end) return
      end.style.width = layer.style.width
      end.style.height = layer.style.height
      end.style.userSelect = 'text'
      run.parentElement!.insertBefore(end, movesStart ? run : run.nextSibling)
    },
    { signal },
  )
}
