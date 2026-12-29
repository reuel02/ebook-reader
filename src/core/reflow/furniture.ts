import type { Line, PageLines } from './lines'
import { bodySize, lineSpacing } from './metrics'

/** Faixa do alto e do pé da página em que cabeçalhos e rodapés podem estar. */
const ZONE = 0.16
/** Fileiras examinadas em cada ponta da página. */
const DEPTH = 3

const ROMAN = 'm{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})'
const NUMBER = `(?:\\d{1,4}|(?=[ivxlcdm])${ROMAN})`
const PAGE_NUMBER = new RegExp(
  `^[^\\p{L}\\d]*(?:p[áa]g(?:ina|\\.)?\\s*)?${NUMBER}(?:\\s*(?:/|de|of)\\s*\\d{1,4})?[^\\p{L}\\d]*$`,
  'iu',
)
const FIRST_NUMBER = new RegExp(`^(${NUMBER})(?=\\s)`, 'i')
const LAST_NUMBER = new RegExp(`(?<=\\s)(${NUMBER})$`, 'i')

type Side = 'top' | 'bottom'
type Row = Line[]

/** Iguala fileiras que só mudam no número. Com `keepNumbers`, "Poema 1" e "Poema 2" diferem. */
function signature(row: Row, keepNumbers: boolean): string {
  const text = row
    .map((l) => l.text)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
  return keepNumbers ? text : text.replace(/\d+/g, '#')
}

function toNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text)
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 }
  const digits = [...text.toLowerCase()].map((c) => values[c]!)
  return digits.reduce((sum, n, i) => sum + (n < (digits[i + 1] ?? 0) ? -n : n), 0)
}

/** Números nas pontas da fileira, onde fica o da página. */
const edgeNumbers = (row: Row) =>
  row.flatMap(({ text }) => {
    if (/^\d{1,4}$/.test(text)) return [Number(text)]
    const found = [FIRST_NUMBER.exec(text)?.[1], LAST_NUMBER.exec(text)?.[1]]
    return found.filter((n) => n !== undefined).map(toNumber)
  })

/** Fileiras de uma ponta da página, da borda para dentro. */
function edgeRows({ lines }: PageLines, side: Side): Row[] {
  const sorted = [...lines].sort((a, b) => (side === 'top' ? a.y - b.y : b.y - a.y))
  const rows: Row[] = []
  for (const line of sorted) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0]!.y - line.y) < line.size * 0.5) row.push(line)
    else if (rows.length > DEPTH) break
    else rows.push([line])
  }
  return rows
}

const isInZone = (row: Row, { height }: PageLines, side: Side) =>
  side === 'top' ? row[0]!.y < height * ZONE : row[0]!.y > height * (1 - ZONE)

/**
 * Cabeçalhos, rodapés e números de página de `page`. São fileiras nas pontas
 * que se repetem, na mesma altura, em alguma das páginas vizinhas, ou que
 * trazem um número que avança junto com as páginas. Comparar só com as vizinhas
 * acompanha cabeçalhos que mudam a cada capítulo ou entre página par e ímpar.
 */
export function findFurniture(page: PageLines, neighbours: readonly PageLines[]): Set<Line> {
  const found = new Set<Line>()
  const spacing = lineSpacing(page.lines)
  const body = bodySize(page.lines)

  for (const side of ['top', 'bottom'] as const) {
    const rows = edgeRows(page, side)
    const others = neighbours.flatMap((other) =>
      edgeRows(other, side).map((row) => ({ row, page: other })),
    )
    // Vai da borda para dentro e para na primeira fileira que é do texto.
    for (const [i, row] of rows.entries()) {
      if (i >= DEPTH || !isInZone(row, page, side)) break
      const { y, size } = row[0]!
      const next = rows[i + 1]?.[0]
      // Fileira colada no texto é texto, ainda que se repita (refrões, por exemplo).
      const isDetached =
        !next || Math.abs(next.y - y) > spacing * 1.25 || Math.abs(next.size - size) > size * 0.08
      const aligned = others.filter((o) => Math.abs(o.row[0]!.y - y) < page.height * 0.012)
      // Com letra maior que a do texto, o número é de capítulo, não de página.
      const isLarge = size >= body * 1.25
      const isFurniture =
        (!isLarge &&
          (row.some((l) => PAGE_NUMBER.test(l.text)) ||
            aligned.some((o) =>
              edgeNumbers(o.row).some((n) =>
                edgeNumbers(row).some((own) => n - own === o.page.page - page.page),
              ),
            ))) ||
        (isDetached && aligned.some((o) => signature(o.row, isLarge) === signature(row, isLarge)))
      if (!isFurniture) break
      row.forEach((line) => found.add(line))
    }
  }
  return found
}
