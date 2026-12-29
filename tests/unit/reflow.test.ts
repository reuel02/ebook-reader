import { describe, expect, it } from 'vitest'
import { blockText, type FlowBlock } from '@/core/reflow/blocks'
import { buildVocabulary, hyphenAction } from '@/core/reflow/hyphen'
import { buildLines, type PageLines, type TextRunBox } from '@/core/reflow/lines'
import { buildSection, planSections, readableRange } from '@/core/reflow/sections'
import { buildPageText } from '@/core/text/pageText'

// ---------- Um diagramador de mentira, com o resultado certo conhecido ----------

interface Style {
  width: number
  height: number
  margin: number
  size: number
  leading: number
  indent: number
  /** Espaço extra entre parágrafos. */
  gap: number
  justified: boolean
  hyphenate: boolean
  linesPerPage: number
  header?: (page: number) => string
  footer?: (page: number) => string
}

const BOOK: Style = {
  width: 400,
  height: 600,
  margin: 60,
  size: 11,
  leading: 14,
  indent: 16,
  gap: 0,
  justified: true,
  hyphenate: true,
  linesPerPage: 28,
  header: (n) => (n % 2 ? 'O NOME DO LIVRO' : 'Ana Autora'),
  footer: (n) => String(n),
}

type Source = string | { heading: string } | { note: string }

/** Largura aproximada de cada letra, para as linhas terem tamanhos variados. */
const widthOf = (text: string, size: number) =>
  [...text].reduce((w, c) => w + (/[ilj.,;:!'| ]/.test(c) ? 0.28 : /[mwMW—]/.test(c) ? 0.8 : 0.5), 0) *
  size

interface Placed {
  text: string
  x: number
  y: number
  width: number
  size: number
}

function breakLines(text: string, style: Style): string[] {
  const max = style.width - style.margin * 2
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const room = max - (lines.length === 0 ? style.indent : 0)
    const joined = line ? `${line} ${word}` : word
    if (widthOf(joined, style.size) <= room) {
      line = joined
      continue
    }
    // Parte a palavra depois de uma vogal, como uma sílaba.
    let cut = 0
    if (style.hyphenate && /^\p{L}{6,}/u.test(word)) {
      for (let i = 2; i < word.length - 2; i++) {
        const fits = widthOf(`${line} ${word.slice(0, i)}-`, style.size) <= room
        if (fits && /[aeiouáéíóúãõ]/i.test(word[i - 1]!) && /\p{L}{3}/u.test(word.slice(i))) cut = i
      }
    }
    if (cut) {
      lines.push(`${line} ${word.slice(0, cut)}-`.trim())
      line = word.slice(cut)
    } else {
      lines.push(line)
      line = word
    }
  }
  lines.push(line)
  return lines
}

function typeset(sources: Source[], style: Style): Map<number, PageLines> {
  const pages: Placed[][] = [[]]
  let notes: string[] = []
  let used = 0
  const top = style.margin + 20
  const place = (text: string, x: number, size: number, justify: boolean) => {
    if (used >= style.linesPerPage) {
      pages.push([])
      used = 0
      notes = []
    }
    const width = justify ? style.width - style.margin - x : widthOf(text, size)
    pages.at(-1)!.push({ text, x, y: top + used * style.leading, width, size })
    used++
  }
  for (const source of sources) {
    if (typeof source === 'object' && 'heading' in source) {
      if (used > 0) {
        pages.push([])
        used = 0
      }
      place(source.heading, style.margin, style.size * 1.7, false)
      used += 2
      continue
    }
    if (typeof source === 'object') {
      notes.push(source.note)
      pages.at(-1)!.push({
        text: source.note,
        x: style.margin,
        y: style.height - style.margin - 12,
        width: widthOf(source.note, style.size * 0.8),
        size: style.size * 0.8,
      })
      continue
    }
    const lines = breakLines(source, style)
    lines.forEach((line, i) => {
      const isLast = i === lines.length - 1
      place(line, style.margin + (i === 0 ? style.indent : 0), style.size, style.justified && !isLast)
    })
    used += style.gap
  }

  return new Map(
    pages.map((placed, i) => {
      const n = i + 1
      const extra: Placed[] = []
      const furniture = (text: string, y: number) =>
        extra.push({ text, x: 150, y, width: widthOf(text, 9), size: 9 })
      if (style.header) furniture(style.header(n), 40)
      // Notas saem depois do texto, como nos PDFs de verdade.
      const isNote = (p: Placed) => p.size < style.size
      const ordered = [...extra, ...placed.filter((p) => !isNote(p)), ...placed.filter(isNote)]
      if (style.footer) {
        const text = style.footer(n)
        ordered.push({ text, x: 195, y: style.height - 30, width: widthOf(text, 9), size: 9 })
      }
      return [n, toPage(n, ordered, style)] as const
    }),
  )
}

function toPage(n: number, placed: Placed[], { width, height }: Style): PageLines {
  const runs = placed.map((p) => ({ str: p.text, hasEOL: true }))
  const { text, starts } = buildPageText(runs)
  const boxes: TextRunBox[] = placed.map((p, i) => ({
    str: p.text,
    hasEOL: true,
    start: starts[i]!,
    x: p.x,
    y: p.y,
    width: p.width,
    size: p.size,
    isHorizontal: true,
  }))
  return { page: n, text, width, height, lines: buildLines(n, text, boxes) }
}

const textOf = (block: FlowBlock) => (block.kind === 'figure' ? `[figura ${block.page}]` : blockText(block))

function reflow(pages: Map<number, PageLines>, chapters: number[] = [], max = 20) {
  const plan = planSections(pages.size, chapters, max)
  return plan.map((_, i) => buildSection(plan, i, pages.size, pages))
}

// ---------- Texto de teste: parágrafos variados e reproduzíveis ----------

const WORDS =
  'manhã cidade janela caminho estrada pequena silêncio memória palavra antiga vento noite madrugada companheiro lentamente esperança conversa montanha biblioteca caderno história horizonte tranquilo verdade pensamento menino morada coragem devagar'.split(
    ' ',
  )

function random(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

function paragraphs(count: number, seed = 7): string[] {
  const next = random(seed)
  const sentence = () => {
    const words = Array.from(
      { length: 5 + Math.floor(next() * 14) },
      () => WORDS[Math.floor(next() * WORDS.length)]!,
    )
    const text = words.join(' ')
    return `${text[0]!.toUpperCase()}${text.slice(1)}${next() < 0.15 ? '?' : '.'}`
  }
  return Array.from({ length: count }, () =>
    Array.from({ length: 1 + Math.floor(next() * 6) }, sentence).join(' '),
  )
}

describe('refluxo de um livro diagramado', () => {
  const source = paragraphs(60)

  /** Parte dos parágrafos que voltou exatamente como era. */
  const recovered = (blocks: FlowBlock[]) => {
    const texts = new Set(blocks.map(textOf))
    return source.filter((p) => texts.has(p)).length / source.length
  }

  it.each([
    ['recuo e justificado', {}],
    ['espaço entre parágrafos', { indent: 0, gap: 1 }],
    ['sem justificar', { justified: false }],
    ['sem hifenização', { hyphenate: false }],
    ['sem cabeçalho nem rodapé', { header: undefined, footer: undefined }],
    ['rodapé "Página 3 de 20"', { footer: (n: number) => `Página ${n} de 20` }],
    ['número junto do cabeçalho', { header: (n: number) => `${n} O NOME DO LIVRO` }],
    ['cabeçalho que muda a cada página', { header: (n: number) => (n % 2 ? `${n + 10} ${WORDS[n]}` : `${WORDS[n]} ${n + 10}`) }],
    ['número em romanos', { footer: (n: number) => ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][n - 1] ?? 'xi' }],
  ] satisfies [string, Partial<Style>][])('devolve os parágrafos: %s', (_, change) => {
    const pages = typeset(source, { ...BOOK, ...change })
    expect(pages.size).toBeGreaterThan(5)
    const blocks = reflow(pages).flat()
    expect(recovered(blocks)).toBeGreaterThanOrEqual(0.95)
    const all = blocks.map(textOf).join('\n')
    expect(all).not.toMatch(/NOME DO LIVRO|Ana Autora|Página \d/)
    // Nenhuma palavra se perde nem se repete, mesmo onde o parágrafo foi mal dividido.
    expect(all.replace(/\s+/g, ' ')).toBe(source.join(' '))
  })

  it('dividir em seções não corta nem repete parágrafos', () => {
    const pages = typeset(source, BOOK)
    const whole = reflow(pages).flat().map(textOf)
    for (const max of [1, 2, 3, 5]) {
      expect(reflow(pages, [], max).flat().map(textOf)).toEqual(whole)
    }
  })

  it('cada pedaço aponta para o mesmo texto na página', () => {
    const pages = typeset(source, BOOK)
    for (const block of reflow(pages).flat()) {
      if (block.kind === 'figure') continue
      for (const { page, start, text } of block.pieces) {
        expect(pages.get(page)!.text.slice(start, start + text.length)).toBe(text)
      }
    }
  })

  it('reconhece títulos e começa a seção no capítulo', () => {
    const [a, b] = [source.slice(0, 25), source.slice(25, 50)]
    const pages = typeset([{ heading: 'Capítulo 1' }, ...a, { heading: 'Capítulo 2' }, ...b], BOOK)
    const chapter = [...pages.values()].find((p) => p.text.includes('Capítulo 2'))!.page
    const sections = reflow(pages, [1, chapter], 100)
    expect(sections).toHaveLength(2)
    expect(sections.map((s) => [s[0]!.kind, textOf(s[0]!)])).toEqual([
      ['heading', 'Capítulo 1'],
      ['heading', 'Capítulo 2'],
    ])
  })

  it('títulos numerados em páginas seguidas não são cabeçalho', () => {
    const poems = [1, 2, 3, 4].flatMap((n) => [{ heading: `Poema ${n}` }, source[n]!])
    const headings = reflow(typeset(poems, BOOK)).flat().filter((b) => b.kind === 'heading')
    expect(headings.map(textOf)).toEqual(['Poema 1', 'Poema 2', 'Poema 3', 'Poema 4'])
  })

  it('a nota de rodapé não corta o parágrafo que passa de página', () => {
    const long = paragraphs(1, 3)[0]!.repeat(12).replace(/([.?])(?=\p{L})/gu, '$1 ')
    const pages = typeset([source[0]!, { note: '1 Ver o capítulo anterior.' }, long], BOOK)
    expect(pages.size).toBeGreaterThan(1)
    const blocks = reflow(pages).flat()
    expect(blocks.map((b) => b.kind)).toEqual(['paragraph', 'paragraph', 'note'])
    expect(textOf(blocks[1]!)).toBe(long)
  })

  it('página só com imagem vira aviso, sem quebrar o parágrafo em volta', () => {
    const pages = typeset(source.slice(0, 20), BOOK)
    const shifted = new Map(
      [...pages.values()].map((p) => {
        const page = p.page > 1 ? p.page + 1 : p.page
        return [page, { ...p, page, lines: p.lines.map((l) => ({ ...l, page })) }] as const
      }),
    )
    shifted.set(2, { page: 2, text: '', width: 400, height: 600, lines: [], isFigure: true })
    const blocks = reflow(shifted).flat()
    expect(blocks.filter((b) => b.kind === 'figure')).toEqual([{ kind: 'figure', page: 2 }])
    expect(blocks.filter((b) => b.kind !== 'figure').map(textOf)).toEqual(
      reflow(pages).flat().map(textOf),
    )
  })

  it('o trecho que atravessa páginas sai limpo', () => {
    const pages = typeset(source, BOOK)
    const first = pages.get(1)!
    const second = pages.get(2)!
    const last = first.lines.at(-2)!
    const quote = readableRange(
      { page: 1, offset: last.start },
      { page: 2, offset: second.lines[2]!.end },
      pages,
    )
    expect(quote).not.toMatch(/Ana Autora|\d|-/)
    expect(source.join(' ')).toContain(quote.replace(/\n/g, ' '))
  })
})

describe('listas e sumário impresso', () => {
  const page = (lines: [text: string, x: number, width?: number][]) =>
    toPage(
      1,
      lines.map(([text, x, width], i) => ({
        text,
        x,
        y: 200 + i * 14,
        width: width ?? widthOf(text, 11),
        size: 11,
      })),
      BOOK,
    )

  it('mantém o item inteiro quando o texto dele fica mais para dentro', () => {
    const blocks = reflow(
      new Map([
        [
          1,
          page([
            ['Leve na viagem o que for mesmo necessário e nada', 60, 280],
            ['mais.', 60],
            ['• Um caderno, porque a memória falha e as', 60, 280],
            ['ideias somem.', 72],
            ['• Água.', 60],
            ['Depois feche a porta e siga pela estrada velha.', 60],
          ]),
        ],
      ]),
    ).flat()
    expect(blocks.map(textOf)).toEqual([
      'Leve na viagem o que for mesmo necessário e nada mais.',
      '• Um caderno, porque a memória falha e as ideias somem.',
      '• Água.',
      'Depois feche a porta e siga pela estrada velha.',
    ])
  })

  it('separa as entradas do sumário e tira o pontilhado', () => {
    const blocks = reflow(
      new Map([
        [
          1,
          page([
            ['A partida . . . . . . . . . . . . . . 7', 60, 280],
            ['O caminho . . . . . . . . . . . . . . 19', 60, 280],
          ]),
        ],
      ]),
    ).flat()
    expect(blocks.map(textOf)).toEqual(['A partida 7', 'O caminho 19'])
  })
})

describe('hífen no fim da linha', () => {
  const vocabulary = buildVocabulary([
    ['O menino tornou a casa, guarda-chuva na mão. Ele deu um passo.', 'Um cami-', 'nho e outro meni-', 'no.'],
  ])

  it.each([
    ['um cami', 'nho longo', 'drop'],
    ['o meni', 'no correu', 'drop'],
    ['tornou', 'se noite', 'keep'],
    ['deu', 'lhe a mão', 'keep'],
    ['para fazê', 'lo agora', 'keep'],
    ['o guarda', 'chuva', 'keep'],
    ['anglo', 'Saxão', 'keep'],
    ['tornou', '-se noite', 'drop'],
    ['de 1990', '2000', null],
  ])('%s-/%s', (before, after, action) => {
    expect(hyphenAction(`${before}-`, after, vocabulary)).toBe(action)
  })

  it('ignora o travessão e o hífen solto', () => {
    expect(hyphenAction('disse ele -', 'e saiu', vocabulary)).toBeNull()
    expect(hyphenAction('disse ele —', 'e saiu', vocabulary)).toBeNull()
  })
})

describe('linhas', () => {
  const run = (str: string, x: number, y: number, change: Partial<TextRunBox> = {}): TextRunBox => ({
    str,
    hasEOL: false,
    start: 0,
    x,
    y,
    width: str.length * 5,
    size: 10,
    isHorizontal: true,
    ...change,
  })
  const lines = (runs: TextRunBox[]) => {
    const { text, starts } = buildPageText(runs)
    return buildLines(1, text, runs.map((r, i) => ({ ...r, start: starts[i]! }))).map((l) => l.text)
  }

  it('junta trechos da mesma linha, com sobrescrito, e ignora texto girado', () => {
    expect(
      lines([
        run('Uma linha', 50, 100),
        run('1', 96, 96, { size: 6 }),
        run(' inteira', 100, 100),
        run('marca', 10, 300, { isHorizontal: false }),
        run('outra', 50, 114),
      ]),
    ).toEqual(['Uma linha1 inteira', 'outra'])
  })

  it('separa colunas que ficam na mesma altura', () => {
    expect(lines([run('fim da esquerda', 50, 500), run('começo', 50, 100)])).toEqual([
      'fim da esquerda',
      'começo',
    ])
  })
})
