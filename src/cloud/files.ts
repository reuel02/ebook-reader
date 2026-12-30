import { importErrorMessage, readPdf } from '@/features/library/importPdf'
import { sha256Hex } from '@/core/ids'
import { storeDownload } from '@/data/books'
import { db } from '@/data/db'
import type { Book, CloudFile } from '@/data/schema'
import {
  BUCKET,
  cloudKey,
  cloudUrl,
  getAccess,
  getClient,
  isNetworkError,
  LoginNeededError,
  OfflineError,
  oneTabAtATime,
} from './client'
import { endTransfer, setCloudState, setTransfer } from './state'

/** Limite por arquivo do plano gratuito do Supabase. */
export const MAX_CLOUD_FILE = 50 * 1024 * 1024
/** Tamanho de pedaço exigido pelo Supabase nos envios retomáveis. */
const CHUNK = 6 * 1024 * 1024
const LIST_PAGE = 1000

let running: Promise<void> | undefined

/**
 * Deixa os arquivos da nuvem iguais à biblioteca: envia os PDFs e capas que
 * faltam, apaga os de livros excluídos e baixa as capas. A lista do que existe
 * vem sempre do próprio armazenamento, então uma falha se corrige na vez seguinte.
 * Os PDFs só descem quando a pessoa pede.
 */
export function syncFiles(): Promise<void> {
  running ??= oneTabAtATime('marginalia-files', run).finally(() => {
    running = undefined
  })
  return running
}

async function run(): Promise<void> {
  try {
    const { userId } = await getAccess()
    if (!(await hasWork())) return
    await refreshCloudFiles(userId)
    const [books, cloud, files, covers] = await Promise.all([
      db.books.toArray(),
      db.cloudFiles.toArray(),
      db.files.toCollection().primaryKeys(),
      db.covers.toCollection().primaryKeys(),
    ])
    const inCloud = new Map(cloud.map((file) => [file.bookId, file]))
    const [pdfs, images] = [new Set(files), new Set(covers)]

    await removeDeleted(userId, books, inCloud)
    const active = books.filter((book) => !book.deletedAt)
    for (const book of active) {
      const remote = inCloud.get(book.id)
      if (remote?.hasCover && !images.has(book.id)) await downloadCover(userId, book.id)
      else if (!remote?.hasCover && images.has(book.id)) await uploadCover(userId, book.id)
    }
    for (const book of active) {
      if (inCloud.get(book.id)?.hasPdf || !pdfs.has(book.id)) continue
      if (book.fileSize <= MAX_CLOUD_FILE) await uploadPdf(userId, book)
    }
  } catch (error) {
    if (isNetworkError(error) || error instanceof LoginNeededError) return
    console.error('Falha ao enviar arquivos', error)
    setCloudState({ problem: uploadErrorMessage(error) })
  }
}

/** Evita consultar o armazenamento a cada minuto quando está tudo no lugar. */
async function hasWork(): Promise<boolean> {
  const [books, cloud, covers] = await Promise.all([
    db.books.toArray(),
    db.cloudFiles.toArray(),
    db.covers.toCollection().primaryKeys(),
  ])
  const inCloud = new Map(cloud.map((file) => [file.bookId, file]))
  const images = new Set(covers)
  return books.some((book) => {
    const remote = inCloud.get(book.id)
    if (book.deletedAt) return remote !== undefined
    const lacksPdf = book.fileSize <= MAX_CLOUD_FILE && !remote?.hasPdf
    return lacksPdf || (remote?.hasCover ?? false) !== images.has(book.id)
  })
}

async function refreshCloudFiles(userId: string): Promise<void> {
  const client = await getClient()
  const found = new Map<string, CloudFile>()
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await client.storage
      .from(BUCKET)
      .list(userId, { limit: LIST_PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw error
    for (const { name } of data) {
      const [bookId = '', extension] = name.split('.')
      const file = found.get(bookId) ?? { bookId, hasPdf: false, hasCover: false }
      if (extension === 'pdf') file.hasPdf = true
      if (extension === 'jpg') file.hasCover = true
      found.set(bookId, file)
    }
    if (data.length < LIST_PAGE) break
  }
  await db.transaction('rw', db.cloudFiles, async () => {
    await db.cloudFiles.clear()
    await db.cloudFiles.bulkPut([...found.values()])
  })
}

async function removeDeleted(userId: string, books: Book[], inCloud: Map<string, CloudFile>) {
  // Só depois que a exclusão chegou ao servidor: antes, outro aparelho pode desfazê-la.
  const waiting = new Set(
    (await db.dirty.toArray()).filter((d) => d.table === 'books').map((d) => d.recordId),
  )
  const ids = books
    .filter((book) => book.deletedAt && inCloud.has(book.id) && !waiting.has(book.id))
    .map((book) => book.id)
  if (ids.length === 0) return
  const client = await getClient()
  const { error } = await client.storage
    .from(BUCKET)
    .remove(ids.flatMap((id) => [`${userId}/${id}.pdf`, `${userId}/${id}.jpg`]))
  if (error) throw error
  await db.cloudFiles.bulkDelete(ids)
}

const markInCloud = (bookId: string, changes: Partial<CloudFile>) =>
  db.transaction('rw', db.cloudFiles, async () => {
    const file = (await db.cloudFiles.get(bookId)) ?? { bookId, hasPdf: false, hasCover: false }
    await db.cloudFiles.put({ ...file, ...changes })
  })

async function uploadCover(userId: string, bookId: string): Promise<void> {
  const cover = await db.covers.get(bookId)
  if (!cover) return
  const client = await getClient()
  const { error } = await client.storage
    .from(BUCKET)
    .upload(`${userId}/${bookId}.jpg`, cover.blob, { contentType: 'image/jpeg' })
  if (error && !isDuplicate(error)) throw error
  await markInCloud(bookId, { hasCover: true })
}

async function downloadCover(userId: string, bookId: string): Promise<void> {
  const client = await getClient()
  const { data, error } = await client.storage.from(BUCKET).download(`${userId}/${bookId}.jpg`)
  if (error) throw error
  await db.covers.put({ bookId, blob: data })
}

const statusOf = (error: unknown) =>
  Number(
    (error as { statusCode?: string | number })?.statusCode ??
      (error as { originalResponse?: { getStatus(): number } })?.originalResponse?.getStatus() ??
      0,
  )
const isDuplicate = (error: unknown) => statusOf(error) === 409

/** Envia em pedaços: se a conexão cair ou o app fechar, continua de onde parou. */
async function uploadPdf(userId: string, { id }: Book): Promise<void> {
  const file = await db.files.get(id)
  if (!file) return
  const { Upload } = await import('tus-js-client')
  setTransfer({ bookId: id, kind: 'upload', fraction: 0 })
  try {
    await new Promise<void>((resolve, reject) => {
      const upload = new Upload(file.blob, {
        endpoint: `${cloudUrl}/storage/v1/upload/resumable`,
        chunkSize: CHUNK,
        retryDelays: [0, 2000, 5000, 10_000],
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        fingerprint: () => Promise.resolve(`marginalia/${userId}/${id}`),
        metadata: {
          bucketName: BUCKET,
          objectName: `${userId}/${id}.pdf`,
          contentType: 'application/pdf',
          cacheControl: '3600',
        },
        onBeforeRequest: async (request) => {
          const { token } = await getAccess()
          request.setHeader('authorization', `Bearer ${token}`)
          request.setHeader('apikey', cloudKey)
        },
        onProgress: (sent, total) =>
          setTransfer({ bookId: id, kind: 'upload', fraction: total ? sent / total : 0 }),
        onSuccess: () => resolve(),
        onError: (error) => (isDuplicate(error) ? resolve() : reject(error)),
      })
      upload
        .findPreviousUploads()
        .then(([previous]) => {
          if (previous) upload.resumeFromPreviousUpload(previous)
          upload.start()
        })
        .catch(reject)
    })
    await markInCloud(id, { hasPdf: true })
  } catch (error) {
    // Sem resposta do servidor, foi a conexão que caiu.
    throw statusOf(error) === 0 ? new OfflineError() : error
  } finally {
    endTransfer(id, 'upload')
  }
}

function uploadErrorMessage(error: unknown): string {
  return statusOf(error) === 413 || /quota|exceeded/i.test(String(error))
    ? 'Não há espaço na nuvem para enviar todos os PDFs. Os que faltam continuam só neste aparelho.'
    : 'Alguns PDFs não foram enviados. O app vai tentar de novo.'
}

export class DownloadError extends Error {}

const downloads = new Map<string, Promise<void>>()

/** Baixa um PDF da nuvem para ler sem internet. */
export function downloadBook(book: Book): Promise<void> {
  const current = downloads.get(book.id)
  if (current) return current
  const download = fetchBook(book).finally(() => {
    downloads.delete(book.id)
    endTransfer(book.id, 'download')
  })
  downloads.set(book.id, download)
  return download
}

async function fetchBook(book: Book): Promise<void> {
  setTransfer({ bookId: book.id, kind: 'download', fraction: 0 })
  let data: ArrayBuffer
  try {
    const { token, userId } = await getAccess()
    const response = await fetch(
      `${cloudUrl}/storage/v1/object/authenticated/${BUCKET}/${userId}/${book.id}.pdf`,
      { headers: { authorization: `Bearer ${token}`, apikey: cloudKey } },
    )
    if (!response.ok || !response.body) {
      throw response.status === 401 || response.status >= 500
        ? new Error(`Resposta ${response.status}`)
        : new DownloadError(
            'O PDF ainda não está na nuvem. Abra o app no aparelho em que você o adicionou e espere o envio terminar.',
          )
    }
    const chunks: Uint8Array<ArrayBuffer>[] = []
    let received = 0
    for (const reader = response.body.getReader(); ; ) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      received += value.length
      setTransfer({
        bookId: book.id,
        kind: 'download',
        fraction: Math.min(1, received / book.fileSize),
      })
    }
    data = await new Blob(chunks).arrayBuffer()
  } catch (error) {
    if (error instanceof DownloadError) throw error
    throw isNetworkError(error)
      ? new DownloadError('A conexão caiu. Conecte-se à internet e tente de novo.')
      : new DownloadError('Não foi possível baixar este livro. Tente de novo.')
  }
  if ((await sha256Hex(data)) !== book.sha256) {
    throw new DownloadError('O arquivo chegou incompleto. Tente de novo.')
  }
  try {
    const { file, cover, pageSizes, hasText } = await readPdf(data)
    await storeDownload(book.id, { file, cover, pageSizes, hasText })
  } catch (error) {
    throw new DownloadError(importErrorMessage(error))
  }
}
