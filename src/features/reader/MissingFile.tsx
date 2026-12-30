import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { DownloadError, downloadBook, MAX_CLOUD_FILE } from '@/cloud/files'
import { useCloudState } from '@/cloud/state'
import type { Book } from '@/data/schema'
import { primaryButton, secondaryButton } from '@/ui/buttons'
import { Message } from '@/ui/Message'

/** O livro está na biblioteca, mas o PDF não está neste aparelho: baixa da nuvem. */
export function MissingFile({ book, onReady }: { book: Book; onReady: () => void }) {
  const { account, transfers } = useCloudState()
  const canDownload = account !== null && book.fileSize <= MAX_CLOUD_FILE
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!canDownload) return
    let cancelled = false
    downloadBook(book).then(
      () => !cancelled && onReady(),
      (reason: unknown) => {
        if (cancelled) return
        setError(
          reason instanceof DownloadError ? reason.message : 'Não foi possível baixar este livro.',
        )
      },
    )
    return () => {
      cancelled = true
    }
  }, [book, canDownload, attempt, onReady])

  if (canDownload && !error) {
    const fraction = transfers.find((t) => t.bookId === book.id && t.kind === 'download')?.fraction
    const percent = Math.round((fraction ?? 0) * 100)
    return (
      <Message title={book.title}>
        <div className="w-60">
          <p>Baixando o livro… {percent}%</p>
          <div
            role="progressbar"
            aria-label="Download do livro"
            aria-valuenow={percent}
            className="mt-3 h-1 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
          </div>
        </div>
        <Link to="/" replace className={secondaryButton}>
          Ir para a biblioteca
        </Link>
      </Message>
    )
  }
  return (
    <Message title="Este livro não está neste aparelho">
      <p>{error || 'Adicione o mesmo PDF de novo para continuar de onde parou.'}</p>
      {canDownload && (
        <button
          type="button"
          className={primaryButton}
          onClick={() => {
            setError('')
            setAttempt((n) => n + 1)
          }}
        >
          Tentar de novo
        </button>
      )}
      <Link to="/" replace className={canDownload ? secondaryButton : primaryButton}>
        Ir para a biblioteca
      </Link>
    </Message>
  )
}
