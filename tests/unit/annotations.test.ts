import { beforeEach, describe, expect, it } from 'vitest'
import { groupByPage, matchesFilter, readableQuote } from '@/core/annotations/list'
import { annotationsToMarkdown } from '@/core/annotations/markdown'
import { mergeLineRects } from '@/core/reader/rects'
import { anchorRangeOnPage, buildAnchor } from '@/core/text/anchor'
import {
  createHighlight,
  createLooseNote,
  listAnnotations,
  removeAnnotation,
  restoreAnnotation,
  toggleBookmark,
  updateAnnotation,
} from '@/data/annotations'
import { exportBackup, importBackup } from '@/data/backup'
import { addBook, deleteBook } from '@/data/books'
import { db } from '@/data/db'
import { savePosition } from '@/data/positions'
import type { Annotation, TextAnchor } from '@/data/schema'

const PAGE_1 = 'Era uma vez um gato.\nO gato dormia.\n'
const PAGE_2 = 'Depois o gato acordou.\n'
const texts = new Map([
  [1, PAGE_1],
  [2, PAGE_2],
])

const anchorFor = (quote: string, text = PAGE_1): TextAnchor => {
  const start = text.indexOf(quote)
  return buildAnchor(
    { page: 1, offset: start },
    { page: 1, offset: start + quote.length },
    new Map([[1, text]]),
  )!
}

describe('âncora', () => {
  it('guarda trecho e contexto, sem espaços nas pontas', () => {
    const anchor = buildAnchor({ page: 1, offset: 3 }, { page: 1, offset: 12 }, texts)
    expect(anchor).toMatchObject({
      start: { page: 1, offset: 4 },
      end: { page: 1, offset: 11 },
      quote: 'uma vez',
      before: 'Era ',
    })
    expect(anchor!.after.startsWith(' um gato')).toBe(true)
    expect(buildAnchor({ page: 1, offset: 20 }, { page: 1, offset: 21 }, texts)).toBeNull()
  })

  it('atravessa páginas', () => {
    const anchor = buildAnchor({ page: 1, offset: 21 }, { page: 2, offset: 6 }, texts)!
    expect(anchor.quote).toBe('O gato dormia.\n\nDepois')
    expect(anchorRangeOnPage(anchor, 1, PAGE_1)).toEqual([21, PAGE_1.length])
    expect(anchorRangeOnPage(anchor, 2, PAGE_2)).toEqual([0, 6])
    expect(anchorRangeOnPage(anchor, 3, 'x')).toBeNull()
  })

  it('apara espaços até na virada de página', () => {
    const end = PAGE_1.length - 1
    expect(buildAnchor({ page: 1, offset: end }, { page: 2, offset: 6 }, texts)).toMatchObject({
      start: { page: 2, offset: 0 },
      quote: 'Depois',
    })
  })

  it('reencontra o trecho quando a extração muda', () => {
    const second = anchorFor('gato dormia')
    const changed = 'Título novo\nEra uma vez um gato. O\ngato  dormia.'
    const [start, end] = anchorRangeOnPage(second, 1, changed)!
    expect(changed.slice(start, end)).toBe('gato  dormia')
    expect(anchorRangeOnPage(second, 1, 'Outro texto.')).toBeNull()
  })

  it('entre repetições, escolhe a do mesmo contexto', () => {
    const text = 'um gato preto e um gato branco'
    const anchor = buildAnchor({ page: 1, offset: 19 }, { page: 1, offset: 23 }, new Map([[1, text]]))!
    expect(anchor.quote).toBe('gato')
    expect(anchorRangeOnPage(anchor, 1, `Capa: ${text}`)).toEqual([25, 29])
  })
})

describe('retângulos do destaque', () => {
  it('une pedaços da linha e separa linhas e colunas', () => {
    const rect = (left: number, top: number, right: number, bottom: number) => ({
      left,
      top,
      right,
      bottom,
    })
    expect(
      mergeLineRects([
        rect(0, 0, 10, 10),
        rect(14, 1, 30, 10),
        rect(80, 0, 90, 10),
        rect(0, 12, 20, 22),
        rect(5, 12, 5, 22),
      ]),
    ).toEqual([rect(0, 0, 30, 10), rect(80, 0, 90, 10), rect(0, 12, 20, 22)])
  })
})

const book = {
  sha256: 'ab'.repeat(32),
  fileName: 'x.pdf',
  title: 'O Gato',
  author: 'Ana',
  pageCount: 9,
  file: new Blob(['x']),
  cover: null,
  pageSizes: [[400, 600]] as [number, number][],
  hasText: true,
}

beforeEach(async () => {
  await Promise.all(db.tables.filter((t) => t.name !== 'meta').map((t) => t.clear()))
})

describe('anotações', () => {
  it('cria, edita, exclui e desfaz', async () => {
    const { id } = await createHighlight('b', anchorFor('um gato'), 'yellow')
    await updateAnnotation(id, { color: 'blue', note: 'bichano' })
    expect(await listAnnotations('b')).toMatchObject([{ color: 'blue', note: 'bichano', page: 1 }])
    await removeAnnotation(id)
    expect(await listAnnotations('b')).toEqual([])
    await restoreAnnotation(id)
    expect(await listAnnotations('b')).toHaveLength(1)
    expect(await db.dirty.count()).toBe(1)
  })

  it('liga e desliga o marcador sem duplicar', async () => {
    await toggleBookmark('b', 3)
    await toggleBookmark('b', 3)
    expect(await listAnnotations('b')).toEqual([])
    await toggleBookmark('b', 3)
    expect(await listAnnotations('b')).toMatchObject([{ type: 'bookmark', page: 3 }])
    expect(await db.annotations.count()).toBe(1)
  })

  it('agrupa por página e filtra', async () => {
    const across = buildAnchor({ page: 1, offset: 21 }, { page: 2, offset: 6 }, texts)!
    const highlight = await createHighlight('b', across, 'pink')
    const pages = groupByPage([highlight])
    expect([...pages.keys()]).toEqual([1, 2])
    expect(matchesFilter(highlight, 'notes')).toBe(false)
    expect(matchesFilter({ ...highlight, note: 'x' }, 'notes')).toBe(true)
    expect(matchesFilter(highlight, 'bookmarks')).toBe(false)
  })
})

describe('Markdown', () => {
  it('desfaz a hifenização e as quebras de linha', () => {
    expect(readableQuote('a leitu-\nra segue\ncalma')).toBe('a leitura segue calma')
  })

  it('exporta na ordem do livro, por capítulo', async () => {
    await createLooseNote('b', 5, { x: 0.5, y: 0.5 }).then(({ id }) =>
      updateAnnotation(id, { note: 'rever *isto*' }),
    )
    await toggleBookmark('b', 2)
    const { id } = await createHighlight('b', anchorFor('uma vez um gato.\nO gato'), 'green')
    await updateAnnotation(id, { note: 'começo' })
    const markdown = annotationsToMarkdown(
      { title: 'O Gato', author: 'Ana' },
      await listAnnotations('b'),
      (page) => (page < 5 ? 'Um' : 'Dois'),
    )
    expect(markdown).toBe(`# O Gato

Ana

## Um

> uma vez um gato. O gato

Página 1, verde

**Nota:** começo

**Marcador**, página 2

## Dois

**Nota**, página 5: rever \\*isto\\*
`)
  })
})

describe('backup', () => {
  const clear = () =>
    Promise.all(db.tables.filter((t) => t.name !== 'meta').map((t) => t.clear()))

  async function sample(): Promise<Annotation> {
    const added = await addBook(book)
    await savePosition(added.book.id, {
      mode: 'page',
      page: 4,
      y: 0,
      textOffset: 0,
      extractionVersion: 1,
    })
    return createHighlight(added.book.id, anchorFor('um gato'), 'yellow')
  }

  it('restaura tudo em um aparelho vazio e não duplica', async () => {
    const highlight = await sample()
    const json = JSON.stringify(await exportBackup())
    await clear()
    expect(await importBackup(json)).toEqual({ changed: 3, books: 1, annotations: 1, skipped: 0 })
    expect(await listAnnotations(highlight.bookId)).toEqual([highlight])
    expect(await db.dirty.count()).toBe(3)
    expect((await importBackup(json)).changed).toBe(0)
  })

  it('mantém a versão mais nova e recupera o que foi excluído', async () => {
    const highlight = await sample()
    const json = JSON.stringify(await exportBackup())
    await db.annotations.update(highlight.id, { note: 'nova', updatedAt: highlight.updatedAt + 5 })
    await importBackup(json)
    expect((await db.annotations.get(highlight.id))?.note).toBe('nova')

    await removeAnnotation(highlight.id)
    await deleteBook(highlight.bookId)
    await importBackup(json)
    expect(await listAnnotations(highlight.bookId)).toHaveLength(1)
    expect((await db.books.get(highlight.bookId))?.deletedAt).toBeTypeOf('number')
  })

  it('recusa arquivo estranho e pula registros inválidos', async () => {
    await expect(importBackup('não é json')).rejects.toThrow('não é um backup')
    await expect(importBackup('{"app":"outro"}')).rejects.toThrow('não é um backup')
    await expect(
      importBackup('{"app":"marginalia","format":99,"data":{}}'),
    ).rejects.toThrow('versão mais nova')

    const highlight = await sample()
    const backup = await exportBackup()
    backup.data.annotations.push({ ...backup.data.annotations[0]!, id: 'y', color: 'javascript:' })
    await clear()
    expect(await importBackup(JSON.stringify(backup))).toMatchObject({ annotations: 1, skipped: 1 })
    expect(await db.annotations.toCollection().primaryKeys()).toEqual([highlight.id])
  })
})
