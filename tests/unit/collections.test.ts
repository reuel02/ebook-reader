import { beforeEach, describe, expect, it } from 'vitest'
import { addBook, deleteBook } from '@/data/books'
import {
  createCollection,
  deleteCollection,
  listCollections,
  renameCollection,
  setInCollection,
} from '@/data/collections'
import { db } from '@/data/db'
import { pageStore } from '@/data/pageTexts'
import { listSessions, saveSession } from '@/data/sessions'

beforeEach(() => Promise.all(db.tables.map((table) => table.clear())))

const add = async (name: string) => {
  const { book } = await addBook({
    sha256: name.repeat(64).slice(0, 64),
    fileName: `${name}.pdf`,
    title: name,
    author: '',
    pageCount: 3,
    file: new Blob([name]),
    cover: null,
    pageSizes: [[1, 1]],
    hasText: true,
  })
  return book.id
}
const summary = async () => (await listCollections()).map((c) => [c.name, c.bookIds.size])

describe('coleções', () => {
  it('cria em ordem alfabética e não repete nomes', async () => {
    const first = await createCollection('Viagem')
    await createCollection('Ética')
    expect((await createCollection('viagem')).id).toBe(first.id)
    expect(await summary()).toEqual([
      ['Ética', 0],
      ['Viagem', 0],
    ])
  })

  it('põe e tira livros usando sempre o mesmo registro', async () => {
    const book = await add('a')
    const { id } = await createCollection('Ficção')
    await setInCollection(book, id, true)
    await setInCollection(book, id, true)
    expect(await summary()).toEqual([['Ficção', 1]])
    await setInCollection(book, id, false)
    expect(await summary()).toEqual([['Ficção', 0]])
    await setInCollection(book, id, true)
    expect(await db.bookCollections.count()).toBe(1)
    expect(await summary()).toEqual([['Ficção', 1]])
  })

  it('tirar de onde nunca esteve não grava nada', async () => {
    const { id } = await createCollection('Ficção')
    await setInCollection(await add('a'), id, false)
    expect(await db.bookCollections.count()).toBe(0)
  })

  it('o livro excluído sai da conta e volta com a coleção', async () => {
    const book = await add('a')
    const { id } = await createCollection('Ficção')
    await setInCollection(book, id, true)
    await deleteBook(book)
    expect(await summary()).toEqual([['Ficção', 0]])
    await add('a')
    expect(await summary()).toEqual([['Ficção', 1]])
  })

  it('renomeia, exclui e marca tudo para sincronizar', async () => {
    const { id } = await createCollection('Ficção')
    await renameCollection(id, 'Romances')
    expect(await summary()).toEqual([['Romances', 0]])
    await deleteCollection(id)
    expect(await summary()).toEqual([])
    expect((await db.dirty.toArray()).map((d) => d.table)).toEqual(['collections'])
  })
})

describe('sessões de leitura', () => {
  it('atualiza a sessão em andamento e só grava quando muda', async () => {
    const book = await add('a')
    const stretch = { startedAt: 1000, activeSeconds: 60, pagesRead: 1 }
    await saveSession('s', book, stretch)
    const first = await db.sessions.get('s')
    await saveSession('s', book, stretch)
    expect(await db.sessions.get('s')).toEqual(first)
    await saveSession('s', book, { ...stretch, activeSeconds: 90 })
    expect(await listSessions(book)).toMatchObject([{ bookId: book, activeSeconds: 90 }])
    expect(await listSessions('outro')).toEqual([])
  })
})

describe('texto guardado para a busca', () => {
  const page = { page: 1, text: 'oi', furniture: [] as [number, number][] }

  it('guarda e devolve as páginas do livro', async () => {
    const store = pageStore(await add('a'))
    await store.save([page])
    expect(await store.load()).toMatchObject([page])
  })

  it('ignora o texto de outra versão da extração e o de livros sem arquivo', async () => {
    const book = await add('a')
    await db.pageTexts.put({ ...page, bookId: book, extractionVersion: 0 })
    expect(await pageStore(book).load()).toEqual([])
    await deleteBook(book)
    await pageStore(book).save([page])
    expect(await db.pageTexts.count()).toBe(0)
  })
})
