import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { rememberOpenBook } from '@/app/lastBook'
import { openPdf, PdfError, type OpenPdf } from '@/core/pdf/document'
import { db } from '@/data/db'
import { loadPosition } from '@/data/positions'
import type { Book, BookLayout, ReadingPosition } from '@/data/schema'
import { primaryButton } from '@/ui/buttons'
import { Message } from '@/ui/Message'
import { MissingFile } from './MissingFile'
import { pointOf } from './pointOf'
import { Reader } from './Reader'

/**
 * Só marca o livro para reabrir sozinho depois que ele se mostrou estável. Se um
 * PDF derrubar o app ao abrir, a próxima abertura cai na biblioteca.
 */
const STABLE_AFTER = 1500

type Problem = 'missing' | 'password' | 'corrupt' | 'unknown'

type State =
  | { status: 'loading' }
  | { status: 'error'; problem: Problem }
  | { status: 'no-file'; book: Book }
  | {
      status: 'ready'
      book: Book
      layout: BookLayout
      position: ReadingPosition | undefined
      doc: PDFDocumentProxy
    }

const problems: Record<Problem, { title: string; text: string }> = {
  missing: {
    title: 'Livro não encontrado',
    text: 'Ele pode ter sido excluído deste aparelho.',
  },
  password: {
    title: 'PDF protegido por senha',
    text: 'Salve uma cópia sem senha e adicione à biblioteca.',
  },
  corrupt: {
    title: 'Não foi possível abrir este PDF',
    text: 'O arquivo está corrompido. Exclua o livro e adicione uma cópia nova.',
  },
  unknown: {
    title: 'Não foi possível abrir este livro',
    text: 'Feche o app, abra de novo e tente outra vez.',
  },
}

export function ReaderPage() {
  const { bookId = '' } = useParams()
  return <BookLoader key={bookId} bookId={bookId} />
}

function BookLoader({ bookId }: { bookId: string }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [downloads, setDownloads] = useState(0)
  const reload = useCallback(() => setDownloads((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    let pdf: OpenPdf | undefined
    let stableTimer: ReturnType<typeof setTimeout> | undefined
    rememberOpenBook(null)

    const load = async (): Promise<State> => {
      const [book, file, layout] = await Promise.all([
        db.books.get(bookId),
        db.files.get(bookId),
        db.layouts.get(bookId),
      ])
      if (!book || book.deletedAt) return { status: 'error', problem: 'missing' }
      if (!file || !layout) return { status: 'no-file', book }
      const position = await loadPosition(bookId)
      pdf = await openPdf(file.blob)
      return { status: 'ready', book, layout, position, doc: pdf.doc }
    }

    load()
      .catch((error: unknown): State => ({
        status: 'error',
        problem: error instanceof PdfError ? error.code : 'unknown',
      }))
      .then((next) => {
        if (cancelled) return pdf?.close()
        setState(next)
        if (next.status !== 'ready') return
        document.title = next.book.title
        stableTimer = setTimeout(() => rememberOpenBook(bookId), STABLE_AFTER)
      })
      .catch(() => {})

    return () => {
      cancelled = true
      clearTimeout(stableTimer)
      void pdf?.close()
    }
  }, [bookId, downloads])

  if (state.status === 'loading') return <Message>Abrindo o livro…</Message>
  if (state.status === 'no-file') return <MissingFile book={state.book} onReady={reload} />
  if (state.status === 'error') {
    const { title, text } = problems[state.problem]
    return (
      <Message title={title}>
        <p>{text}</p>
        <Link to="/" replace className={primaryButton}>
          Ir para a biblioteca
        </Link>
      </Message>
    )
  }
  return (
    <Reader
      book={state.book}
      doc={state.doc}
      layout={state.layout}
      start={state.position ? pointOf(state.position) : { page: 1, y: 0 }}
      startMode={state.position?.mode ?? 'page'}
      startedAt={state.position?.updatedAt ?? 0}
    />
  )
}
