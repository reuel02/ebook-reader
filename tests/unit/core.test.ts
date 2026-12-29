import { describe, expect, it } from 'vitest'
import { bookIdFromHash } from '@/core/ids'
import { commonMargins, marginsForPage, measureMargins, NO_MARGINS } from '@/core/pdf/margins'
import { currentEntry } from '@/core/pdf/outline'
import { RenderQueue } from '@/core/pdf/renderQueue'
import { chooseAuthor, chooseTitle } from '@/core/pdf/title'
import {
  buildScrollLayout,
  canvasRatio,
  frameFor,
  frameToY,
  pageAtOffset,
  yToFrame,
} from '@/core/reader/layout'
import { percentRead, statusAfterMove } from '@/core/reader/progress'
import { buildPageText, offsetAtY } from '@/core/text/pageText'

describe('ID do livro', () => {
  it('é um UUID válido e estável', () => {
    const id = bookIdFromHash('ab'.repeat(32))
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(bookIdFromHash('ab'.repeat(32))).toBe(id)
  })
})

describe('título e autor', () => {
  it.each([
    ['Dom Casmurro', 'x.pdf', 'Dom Casmurro'],
    ['Microsoft Word - cap1.doc', 'O_Cortiço.pdf', 'O Cortiço'],
    ['untitled', 'Vidas  Secas.PDF', 'Vidas Secas'],
    ['livro_final.indd', 'Iracema.pdf', 'Iracema'],
    [undefined, '.pdf', 'Livro sem título'],
  ])('%s + %s → %s', (meta, file, expected) => {
    expect(chooseTitle(meta, file)).toBe(expected)
  })

  it('descarta autor genérico', () => {
    expect(chooseAuthor('Unknown')).toBe('')
    expect(chooseAuthor(' Machado  de Assis ')).toBe('Machado de Assis')
  })
})

describe('margens', () => {
  const draw = (w: number, h: number, box: [number, number, number, number]) => {
    const data = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let y = box[1]; y < box[3]; y++)
      for (let x = box[0]; x < box[2]; x++) data.set([0, 0, 0, 255], (y * w + x) * 4)
    return data
  }

  it('mede o espaço em volta do conteúdo', () => {
    expect(measureMargins(draw(100, 200, [10, 40, 80, 180]), 100, 200)).toEqual({
      left: 0.1,
      top: 0.2,
      right: 0.2,
      bottom: 0.1,
    })
  })

  it('ignora um pixel isolado e devolve null para página em branco', () => {
    expect(measureMargins(draw(50, 50, [5, 5, 6, 6]), 50, 50)).toBeNull()
  })

  it('ignora capas no corte comum e nunca esconde conteúdo de uma página', () => {
    const text = { left: 0.15, top: 0.1, right: 0.15, bottom: 0.1 }
    const common = commonMargins([NO_MARGINS, text, text, null])
    expect(common).toEqual(text)
    const wide = marginsForPage(common, { ...text, right: 0.02 })
    expect(wide.right).toBeCloseTo(0.005)
    expect(wide.left).toBeCloseTo(0.135)
    expect(marginsForPage(common, NO_MARGINS)).toEqual(NO_MARGINS)
  })
})

describe('medidas da página', () => {
  const area = { width: 375, height: 700 }

  it('ajusta à largura e à página inteira', () => {
    expect(frameFor([500, 1000], NO_MARGINS, area, 'width', 1)).toMatchObject({
      width: 375,
      height: 750,
    })
    expect(frameFor([500, 1000], NO_MARGINS, area, 'page', 1)).toMatchObject({
      width: 350,
      height: 700,
    })
  })

  it('com corte, a parte visível ocupa a largura toda', () => {
    const margins = { left: 0.1, top: 0.1, right: 0.1, bottom: 0.1 }
    const frame = frameFor([500, 800], margins, area, 'width', 1)
    expect(frame.width).toBeCloseTo(375)
    expect(frame.fullWidth).toBeCloseTo(375 / 0.8)
    expect(frameToY(frame, yToFrame(frame, 0.42))).toBeCloseTo(0.42)
  })

  it('acha a página de cada altura', () => {
    const layout = buildScrollLayout([100, 200, 50], 10)
    expect(layout).toEqual({ tops: [0, 110, 320], total: 370 })
    expect([-5, 0, 109, 110, 319, 320, 999].map((y) => pageAtOffset(layout, y))).toEqual([
      1, 1, 1, 2, 2, 3, 3,
    ])
  })

  it('respeita o limite de pixels do canvas', () => {
    expect(canvasRatio(400, 600, 2, 8e6)).toBe(2)
    const ratio = canvasRatio(2000, 3000, 3, 8e6)
    expect(2000 * 3000 * ratio ** 2).toBeCloseTo(8e6)
  })
})

describe('progresso', () => {
  it('vai de 0 a 100', () => {
    expect([1, 251, 501].map((p) => percentRead(p, 501))).toEqual([0, 50, 100])
    expect(percentRead(1, 1)).toBe(100)
  })

  it('só conclui quem chega ao fim lendo', () => {
    expect(statusAfterMove('unread', 1, 1, 300)).toBe('reading')
    expect(statusAfterMove('reading', 299, 300, 300)).toBe('finished')
    expect(statusAfterMove('reading', 20, 300, 300)).toBe('reading')
    expect(statusAfterMove('finished', 5, 6, 300)).toBe('finished')
  })
})

describe('texto canônico', () => {
  const runs = [
    { str: 'Capítulo 1', hasEOL: true },
    { str: 'Era uma ', hasEOL: false },
    { str: 'vez', hasEOL: true },
  ]

  it('guarda onde cada trecho começa', () => {
    const { text, starts } = buildPageText(runs)
    expect(text).toBe('Capítulo 1\nEra uma vez\n')
    expect(starts.map((s, i) => text.slice(s, s + runs[i]!.str.length))).toEqual(
      runs.map((r) => r.str),
    )
  })

  it('acha o primeiro trecho a partir de uma altura', () => {
    const index = buildPageText(runs)
    const bottoms = [0.1, 0.5, 0.5]
    expect(offsetAtY(runs, index, bottoms, 0)).toBe(0)
    expect(offsetAtY(runs, index, bottoms, 0.3)).toBe(11)
    expect(offsetAtY(runs, index, bottoms, 0.9)).toBeNull()
  })
})

describe('sumário', () => {
  it('acha o capítulo atual', () => {
    const entries = [
      { id: '0', title: 'A', level: 0, page: 3 },
      { id: '1', title: 'B', level: 0, page: 10 },
      { id: '2', title: 'B.1', level: 1, page: 10 },
    ]
    expect(currentEntry(entries, 2)).toBeUndefined()
    expect(currentEntry(entries, 9)?.title).toBe('A')
    expect(currentEntry(entries, 50)?.title).toBe('B.1')
  })
})

describe('fila de desenho', () => {
  it('atende a prioridade, uma por vez, e sobrevive a falhas e cancelamentos', async () => {
    const queue = new RenderQueue()
    const order: string[] = []
    const { signal } = new AbortController()
    const task = (name: string) => () => {
      order.push(name)
      return Promise.resolve(name)
    }
    const cancelled = new AbortController()
    const first = queue.add(5, signal, task('primeira'))
    const failing = queue.add(3, signal, () => Promise.reject(new Error('falhou')))
    const neighbour = queue.add(2, signal, task('vizinha'))
    const dropped = queue.add(1, cancelled.signal, task('cancelada'))
    const current = queue.add(0, signal, task('atual'))
    cancelled.abort()

    await expect(dropped).rejects.toThrow('Cancelado')
    await expect(failing).rejects.toThrow('falhou')
    await Promise.all([first, neighbour, current])
    expect(order).toEqual(['primeira', 'atual', 'vizinha'])
  })
})
