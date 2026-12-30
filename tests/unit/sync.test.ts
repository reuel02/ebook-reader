import { beforeEach, describe, expect, it } from 'vitest'
import { decodeRow, encodeChange } from '@/cloud/wire'
import { createHighlight, listAnnotations, updateAnnotation } from '@/data/annotations'
import { addBook, deleteBook, updateBook } from '@/data/books'
import { db } from '@/data/db'
import { isSame, mergeRows } from '@/data/merge'
import { savePosition } from '@/data/positions'
import type { Row } from '@/data/records'
import type { Annotation, Book } from '@/data/schema'
import {
  applyRemote,
  confirmSent,
  getCursor,
  linkAccount,
  pendingChanges,
  type LocalChange,
} from '@/data/sync'

const book = (changes: Partial<Book> = {}): Row => ({
  id: 'livro',
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  rev: 1,
  sha256: 'a'.repeat(64),
  fileName: 'x.pdf',
  fileSize: 1,
  title: 'Título',
  author: 'Autor',
  pageCount: 10,
  status: 'unread',
  finishedAt: null,
  ...changes,
})
const annotation = (changes: Partial<Annotation> = {}): Row => ({
  id: 'nota',
  createdAt: 1,
  updatedAt: 1,
  deletedAt: null,
  rev: 1,
  bookId: 'livro',
  type: 'highlight',
  page: 1,
  color: 'yellow',
  note: '',
  anchor: null,
  point: null,
  ...changes,
})

describe('juntar versões', () => {
  it('mantém o que cada aparelho mudou', () => {
    const merged = mergeRows(
      'books',
      book(),
      book({ title: 'Novo título', updatedAt: 5 }),
      book({ status: 'finished', finishedAt: 9, updatedAt: 9, rev: 2 }),
    )
    expect(merged).toMatchObject({ title: 'Novo título', status: 'finished', finishedAt: 9, updatedAt: 9 })
  })

  it('no mesmo campo, vale a edição mais recente', () => {
    const local = book({ title: 'Celular', updatedAt: 9 })
    const remote = book({ title: 'Computador', updatedAt: 5 })
    expect(mergeRows('books', book(), local, remote).title).toBe('Celular')
    expect(mergeRows('books', book(), remote, local).title).toBe('Celular')
  })

  it('não separa o status da data de conclusão', () => {
    const base = book({ status: 'reading' })
    const local = book({ status: 'finished', finishedAt: 5, updatedAt: 5 })
    const remote = book({ status: 'unread', updatedAt: 9 })
    expect(mergeRows('books', base, local, remote)).toMatchObject({ status: 'unread', finishedAt: null })
  })

  it('guarda as duas notas quando elas divergem', () => {
    const local = annotation({ note: 'do celular', updatedAt: 9 })
    const remote = annotation({ note: 'do computador', color: 'blue', updatedAt: 5 })
    const merged = mergeRows('annotations', annotation({ note: 'antes' }), local, remote)
    expect(merged.note).toBe('do celular\n\n[Outra versão desta nota]\ndo computador')
    expect(merged.color).toBe('blue')
    // Juntar de novo não repete o texto.
    expect(mergeRows('annotations', null, merged, remote).note).toBe(merged.note)
  })

  it('respeita a nota apagada só de um lado', () => {
    const base = annotation({ note: 'antiga' })
    const merged = mergeRows('annotations', base, annotation({ note: '', updatedAt: 5 }), {
      ...base,
      color: 'pink',
      updatedAt: 9,
    })
    expect(merged).toMatchObject({ note: '', color: 'pink' })
  })

  it('editar prevalece sobre excluir', () => {
    const deleted = annotation({ deletedAt: 9, updatedAt: 9 })
    const edited = annotation({ note: 'importante', updatedAt: 5 })
    expect(mergeRows('annotations', annotation(), deleted, edited)).toMatchObject({
      deletedAt: null,
      note: 'importante',
    })
    // Sem edição, a exclusão vale.
    expect(mergeRows('annotations', annotation(), annotation(), deleted).deletedAt).toBe(9)
  })

  it('abrir o livro em outro aparelho não desfaz a exclusão', () => {
    const deleted = book({ deletedAt: 5, updatedAt: 5 })
    const opened = book({ status: 'reading', updatedAt: 9 })
    expect(mergeRows('books', book(), deleted, opened).deletedAt).toBe(5)
  })

  it('desfazer uma exclusão prevalece', () => {
    const base = annotation({ deletedAt: 3 })
    const restored = annotation({ updatedAt: 5 })
    const untouched = annotation({ deletedAt: 3, updatedAt: 9 })
    expect(mergeRows('annotations', base, restored, untouched).deletedAt).toBeNull()
  })

  it('compara sem ligar para a ordem dos campos', () => {
    expect(isSame({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toBe(true)
    expect(isSame({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(isSame([1, 2], [2, 1])).toBe(false)
  })
})

describe('fila de envio', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.filter((t) => t.name !== 'meta').map((t) => t.clear()))
    await db.meta.bulkDelete(['syncUser', 'syncCursor'])
  })

  const newBook = () =>
    addBook({
      sha256: 'ab'.repeat(32),
      fileName: 'x.pdf',
      title: 'Livro',
      author: '',
      pageCount: 10,
      file: new Blob(['pdf']),
      cover: null,
      pageSizes: [[1, 1]],
      hasText: true,
    }).then((r) => r.book)
  const pending = () => pendingChanges(100, new Set())
  const anchor = {
    start: { page: 1, offset: 0 },
    end: { page: 1, offset: 4 },
    quote: 'Era ',
    before: '',
    after: '',
    extractionVersion: 1,
  }

  /** Imita o servidor: aceita tudo o que está pendente. */
  async function sendAll(firstRev = 1) {
    const changes = await pending()
    for (const [i, change] of changes.entries()) await confirmSent(change, firstRev + i)
    return changes
  }
  const received = (change: LocalChange, changes: object, rev: number) => ({
    table: change.table,
    row: { ...change.row, ...changes, rev } as Row,
  })

  it('vai e volta do servidor sem mudar nada', async () => {
    const { id } = await newBook()
    await createHighlight(id, anchor, 'green')
    await savePosition(id, { mode: 'text', page: 2, y: 0.1234567, textOffset: 7, extractionVersion: 1 })
    const changes = await pending()
    expect(changes).toHaveLength(3)
    for (const change of changes) {
      const { tbl, base, data } = JSON.parse(JSON.stringify(encodeChange(change))) as ReturnType<
        typeof encodeChange
      >
      expect(base).toBeNull()
      expect(data).not.toHaveProperty('rev')
      expect(decodeRow(tbl, { ...data, rev: 8 })).toEqual({
        table: change.table,
        row: { ...change.row, rev: 8 },
      })
    }
  })

  it('não perde a mudança feita durante o envio', async () => {
    const { id } = await newBook()
    const [change] = await pending()
    await updateBook(id, { title: 'Durante o envio' })
    await confirmSent(change!, 1)
    const [again] = await pending()
    expect(again).toMatchObject({ baseRev: 1, row: { title: 'Durante o envio' } })
    await confirmSent(again!, 2)
    expect(await pending()).toEqual([])
  })

  it('junta a mudança de fora com a que ainda não foi enviada', async () => {
    const { id } = await newBook()
    const [sent] = await sendAll()
    await updateBook(id, { title: 'Daqui' })
    await applyRemote([received(sent!, { author: 'De lá', updatedAt: Date.now() + 5 }, 2)], 2)

    expect(await db.books.get(id)).toMatchObject({ title: 'Daqui', author: 'De lá', rev: 2 })
    expect(await getCursor()).toBe(2)
    expect(await pending()).toMatchObject([{ baseRev: 2, row: { title: 'Daqui', author: 'De lá' } }])
  })

  it('duas notas offline no mesmo destaque sobrevivem', async () => {
    const { id } = await newBook()
    const highlight = await createHighlight(id, anchor, 'green')
    const sent = (await sendAll()).find((c) => c.table === 'annotations')!
    await updateAnnotation(highlight.id, { note: 'daqui' })
    await applyRemote([received(sent, { note: 'de lá', updatedAt: 1 }, 5)])
    const [merged] = await listAnnotations(id)
    expect(merged!.note).toContain('daqui')
    expect(merged!.note).toContain('de lá')
  })

  it('ignora o eco do que este aparelho mandou', async () => {
    const { id } = await newBook()
    const [sent] = await sendAll()
    await updateBook(id, { title: 'Depois' })
    await applyRemote([received(sent!, {}, 1)])
    expect((await db.books.get(id))?.title).toBe('Depois')
  })

  it('exclusão feita em outro aparelho apaga o PDF daqui', async () => {
    await newBook()
    const [sent] = await sendAll()
    await applyRemote([received(sent!, { deletedAt: 5, updatedAt: 5 }, 2)])
    expect(await db.files.count()).toBe(0)
    expect(await db.layouts.count()).toBe(0)
    expect(await pending()).toEqual([])
  })

  it('livro excluído lá e editado aqui continua na biblioteca, com o PDF', async () => {
    const { id } = await newBook()
    const [sent] = await sendAll()
    await updateBook(id, { title: 'Corrigido' })
    await applyRemote([received(sent!, { deletedAt: 5, updatedAt: 5 }, 2)])
    expect((await db.books.get(id))?.deletedAt).toBeNull()
    expect(await db.files.count()).toBe(1)
    await deleteBook(id)
    expect((await db.books.get(id))?.deletedAt).toBeTypeOf('number')
  })

  it('não mistura contas sem permissão', async () => {
    await newBook()
    expect(await linkAccount('ana')).toBe('ok')
    await sendAll()
    expect(await linkAccount('ana')).toBe('ok')
    expect(await pending()).toEqual([])

    expect(await linkAccount('bia')).toBe('other-account')
    expect(await pending()).toEqual([])
    expect(await linkAccount('bia', true)).toBe('ok')
    expect(await pending()).toMatchObject([{ baseRev: null }])
    expect(await getCursor()).toBe(0)
  })
})
