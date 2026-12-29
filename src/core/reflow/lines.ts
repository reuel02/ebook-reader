/** Trecho de texto do PDF com posição na página, em pontos a partir do canto superior esquerdo. */
export interface TextRunBox {
  str: string
  hasEOL: boolean
  /** Posição no texto canônico da página. */
  start: number
  x: number
  /** Linha de base. */
  y: number
  width: number
  size: number
  /** Falso para texto girado, como marcas d'água e avisos na lateral. */
  isHorizontal: boolean
}

export interface Line {
  page: number
  text: string
  /** Intervalo no texto canônico, sem espaços nas pontas. */
  start: number
  end: number
  x0: number
  x1: number
  y: number
  size: number
}

export interface PageLines {
  page: number
  /** Texto canônico da página. */
  text: string
  width: number
  height: number
  lines: Line[]
  /** Sem texto, mas com alguma imagem ou desenho. */
  isFigure?: boolean
}

/** Agrupa os trechos em linhas, na ordem em que o PDF os traz. */
export function buildLines(page: number, text: string, runs: readonly TextRunBox[]): Line[] {
  const lines: Line[] = []
  let open: { start: number; end: number; boxes: TextRunBox[] } | null = null

  const close = () => {
    if (!open) return
    const { boxes } = open
    let { start, end } = open
    while (start < end && /\s/.test(text[start]!)) start++
    while (end > start && /\s/.test(text[end - 1]!)) end--
    if (start < end) {
      const main = boxes.reduce((a, b) => (b.str.length > a.str.length ? b : a))
      lines.push({
        page,
        text: text.slice(start, end),
        start,
        end,
        x0: Math.min(...boxes.map((b) => b.x)),
        x1: Math.max(...boxes.map((b) => b.x + b.width)),
        y: main.y,
        size: main.size,
      })
    }
    open = null
  }

  for (const run of runs) {
    const isBlank = run.str.trim() === ''
    if (!run.isHorizontal) {
      close()
      continue
    }
    if (!isBlank) {
      const last = open?.boxes.at(-1)
      if (last) {
        const size = Math.max(last.size, run.size)
        const isOtherLine = Math.abs(run.y - last.y) > size * 0.6
        const jumpsBack = run.x < last.x + last.width - size * 2
        if (isOtherLine || jumpsBack) close()
      }
      open ??= { start: run.start, end: run.start, boxes: [] }
      open.boxes.push(run)
      open.end = run.start + run.str.length
    }
    if (run.hasEOL) close()
  }
  close()
  return lines
}
