import { sha256Hex } from '@/core/ids'
import { detectText, openPdf, PdfError, readPageSizes } from '@/core/pdf/document'
import { renderCover } from '@/core/pdf/render'
import { chooseAuthor, chooseTitle } from '@/core/pdf/title'
import { addBook, findDuplicate } from '@/data/books'

export type ImportOutcome =
  | { kind: 'added' | 'restored'; bookId: string; title: string; hasText: boolean }
  | { kind: 'duplicate'; bookId: string; title: string }

/** O que se calcula do PDF uma única vez, ao trazê-lo para o aparelho. */
export async function readPdf(data: ArrayBuffer, onProgress?: (fraction: number) => void) {
  // Cópia própria: o File original aponta para um arquivo que pode sumir.
  const file = new Blob([data], { type: 'application/pdf' })
  const pdf = await openPdf(file)
  try {
    const { doc } = pdf
    const pageSizes = await readPageSizes(doc, onProgress)
    const cover = await renderCover(doc).catch(() => null)
    const hasText = await detectText(doc)
    const info: { Title?: unknown; Author?: unknown } = await doc.getMetadata().then(
      (metadata) => metadata.info,
      () => ({}),
    )
    return { file, pageSizes, cover, hasText, info }
  } finally {
    await pdf.close()
  }
}

export async function importPdf(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<ImportOutcome> {
  const data = await file.arrayBuffer()
  const sha256 = await sha256Hex(data)
  const duplicate = await findDuplicate(sha256)
  if (duplicate) return { kind: 'duplicate', bookId: duplicate.id, title: duplicate.title }

  const { info, ...content } = await readPdf(data, onProgress)
  const { book, restored } = await addBook({
    ...content,
    sha256,
    fileName: file.name,
    title: chooseTitle(info.Title, file.name),
    author: chooseAuthor(info.Author),
    pageCount: content.pageSizes.length,
  })
  return {
    kind: restored ? 'restored' : 'added',
    bookId: book.id,
    title: book.title,
    hasText: content.hasText,
  }
}

export function importErrorMessage(error: unknown): string {
  if (error instanceof PdfError) {
    return error.code === 'password'
      ? 'Este PDF está protegido por senha. Salve uma cópia sem senha e adicione de novo.'
      : 'Este arquivo está corrompido ou não é um PDF. Tente baixá-lo outra vez.'
  }
  const name = error instanceof Error ? `${error.name} ${error.message}` : ''
  if (/quota/i.test(name)) {
    return 'Não há espaço neste aparelho. Exclua algum livro ou libere espaço e tente de novo.'
  }
  if (/blob/i.test(name)) {
    return 'O navegador não guarda livros em aba privada. Abra o app numa aba normal.'
  }
  return 'Não foi possível guardar este livro. Tente de novo.'
}
