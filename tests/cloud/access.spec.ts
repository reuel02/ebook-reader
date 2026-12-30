import { expect, test } from '@playwright/test'
import { bookRow, newUser, pull, push, visitor } from './server'

const TABLES = [
  'books',
  'annotations',
  'reading_positions',
  'reading_sessions',
  'collections',
  'book_collections',
  'sync_counters',
]

// São regras do servidor: não dependem do navegador.
test.skip(({ isMobile }) => !isMobile, 'basta rodar uma vez')

test('quem não entrou não vê nem grava nada', async () => {
  const anyone = visitor()
  for (const table of TABLES) {
    expect((await anyone.from(table).select()).error, table).toBeTruthy()
  }
  expect((await anyone.rpc('pull_changes', { since: 0 })).error).toBeTruthy()
  expect((await anyone.rpc('push_changes', { changes: [] })).error).toBeTruthy()
  expect((await anyone.auth.signUp({ email: 'a@b.test', password: '1234567890' })).error?.code).toBe(
    'signup_disabled',
  )
})

test('uma conta não alcança os dados nem os arquivos da outra', async () => {
  const [ana, bia] = await Promise.all([newUser(), newUser()])
  const id = crypto.randomUUID()
  await push(ana.client, { data: bookRow(id, { title: 'Da Ana' }) })
  const path = `${ana.id}/${id}.pdf`
  const pdf = new Blob(['%PDF-'], { type: 'application/pdf' })
  expect((await ana.client.storage.from('books').upload(path, pdf)).error).toBeNull()

  // Ler
  expect(await pull(bia.client)).toEqual([])
  expect((await bia.client.from('books').select()).data).toEqual([])
  const files = bia.client.storage.from('books')
  expect((await files.list(ana.id)).data).toEqual([])
  expect((await files.download(path)).error).toBeTruthy()
  expect((await files.createSignedUrl(path, 60)).error).toBeTruthy()
  const open = await fetch(files.getPublicUrl(path).data.publicUrl)
  expect(open.ok).toBe(false)

  // Gravar, inclusive se passando pela outra
  await bia.client.from('books').update({ title: 'Invadido' }).eq('id', id)
  const forged = { ...bookRow(crypto.randomUUID()), user_id: ana.id, rev: 1 }
  expect((await bia.client.from('books').insert(forged)).error).toBeTruthy()
  await push(bia.client, { data: { ...bookRow(crypto.randomUUID()), user_id: ana.id } })
  expect((await files.upload(`${ana.id}/outro.pdf`, pdf)).error).toBeTruthy()
  await files.remove([path])

  const rows = await pull(ana.client)
  expect(rows.map((r) => r.data.title)).toEqual(['Da Ana'])
  expect((await ana.client.storage.from('books').download(path)).error).toBeNull()

  // O mesmo PDF tem o mesmo ID nas duas contas, sem conflito.
  expect((await push(bia.client, { data: bookRow(id) }))[0]!.status).toBe('saved')
})

test('ninguém apaga linhas, muda o dono nem mexe no contador', async () => {
  const [ana, bia] = await Promise.all([newUser(), newUser()])
  const id = crypto.randomUUID()
  await push(ana.client, { data: bookRow(id) })
  expect((await ana.client.from('books').delete().eq('id', id)).error).toBeTruthy()
  expect((await ana.client.from('books').update({ user_id: bia.id }).eq('id', id)).error).toBeTruthy()
  expect((await ana.client.from('sync_counters').select()).error).toBeTruthy()
  expect(await pull(ana.client)).toHaveLength(1)
})

test('só grava por cima da versão que o aparelho conhecia', async () => {
  const { client } = await newUser()
  const id = crypto.randomUUID()
  const [first] = await push(client, { data: bookRow(id) })
  const [second] = await push(client, { base: first!.rev, data: bookRow(id, { title: 'Dois' }) })
  expect(second!.status).toBe('saved')
  expect(second!.rev).toBeGreaterThan(first!.rev!)

  const [stale] = await push(client, { base: first!.rev, data: bookRow(id, { title: 'Velho' }) })
  expect(stale).toMatchObject({ status: 'conflict', current: { title: 'Dois', rev: second!.rev } })
  const [unaware] = await push(client, { data: bookRow(id, { title: 'Novo?' }) })
  expect(unaware).toMatchObject({ status: 'conflict', current: { title: 'Dois' } })
})

test('um registro inválido não impede os outros, e campo desconhecido é ignorado', async () => {
  const { client } = await newUser()
  const good = crypto.randomUUID()
  const results = await push(
    client,
    { data: bookRow(crypto.randomUUID(), { status: 'inexistente' }) },
    { data: { ...bookRow('isto-nao-e-um-id') } },
    { data: bookRow(good, { campo_do_futuro: 1 }) },
  )
  expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected', 'saved'])
  expect((await pull(client)).map((r) => r.data.id)).toEqual([good])
})

test('gravações simultâneas nunca escondem uma revisão', async () => {
  const { client } = await newUser()
  const seen = new Set<unknown>()
  let cursor = 0
  let writing = true
  const read = async () => {
    while (writing) {
      for (const row of await pull(client, cursor, 7)) {
        seen.add(row.data.id)
        cursor = row.rev
      }
    }
  }
  const reading = read()
  await Promise.all(
    Array.from({ length: 12 }, () =>
      push(client, ...Array.from({ length: 5 }, () => ({ data: bookRow(crypto.randomUUID()) }))),
    ),
  )
  writing = false
  await reading
  for (const row of await pull(client, cursor)) seen.add(row.data.id)
  expect(seen.size).toBe(60)
})
