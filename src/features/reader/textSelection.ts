/**
 * Mantém a seleção estável sobre a camada de texto. Sem isso, arrastar por uma
 * área vazia entre linhas seleciona a página inteira de uma vez.
 *
 * Técnica do TextLayerBuilder do PDF.js (Mozilla, licença Apache 2.0): enquanto
 * há seleção, um elemento não selecionável cobre o vazio, logo após o último
 * trecho selecionado.
 */
const layers = new Map<HTMLElement, HTMLElement>()
let controller: AbortController | undefined

export function registerTextLayer(layer: HTMLElement): () => void {
  const end = document.createElement('div')
  end.className = 'endOfContent'
  layer.append(end)
  layers.set(layer, end)
  if (!controller) listen()
  return () => {
    layers.delete(layer)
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
