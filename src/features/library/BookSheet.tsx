import { useLiveQuery } from 'dexie-react-hooks'
import { Download, HardDrive, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { isIOS } from '@/app/platform'
import { useCloudState } from '@/cloud/state'
import { deleteBook, removeDownload, updateBook } from '@/data/books'
import { db } from '@/data/db'
import type { BookStatus } from '@/data/schema'
import { primaryButton, quietButton, secondaryButton } from '@/ui/buttons'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { field } from '@/ui/field'
import { formatBytes } from './format'
import type { LibraryBook } from './libraryView'

const statusOptions = [
  { value: 'unread', label: 'Não lido' },
  { value: 'reading', label: 'Lendo' },
  { value: 'finished', label: 'Concluído' },
] as const satisfies { value: BookStatus; label: string }[]

export function BookSheet({ item, onClose }: { item: LibraryBook; onClose: () => void }) {
  const { book, isDownloaded } = item
  const navigate = useNavigate()
  const { account } = useCloudState()
  const isInCloud = useLiveQuery(async () => (await db.cloudFiles.get(book.id))?.hasPdf) ?? false
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author)
  const [status, setStatus] = useState<BookStatus>(book.status)
  const [confirming, setConfirming] = useState(false)

  if (confirming) {
    return (
      <Sheet title="Excluir este livro?" onClose={onClose}>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-pretty">
            O PDF de <strong>{book.title}</strong> será apagado{' '}
            {account ? 'da nuvem e de todos os seus aparelhos' : 'deste aparelho'}. Seu progresso e
            suas anotações ficam guardados e voltam se você adicionar o mesmo arquivo de novo.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={secondaryButton} onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => void deleteBook(book.id).then(onClose)}
            >
              Excluir livro
            </button>
          </div>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title="Detalhes do livro" onClose={onClose}>
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          void updateBook(book.id, {
            title: title.trim() || book.title,
            author: author.trim(),
            status,
          }).then(onClose)
        }}
      >
        <label className="text-sm text-muted">
          Título
          <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="text-sm text-muted">
          Autor
          <input className={field} value={author} onChange={(e) => setAuthor(e.target.value)} />
        </label>
        <Segmented label="Status" value={status} options={statusOptions} onChange={setStatus} />
        <p className="text-sm text-muted">
          {book.pageCount} {book.pageCount === 1 ? 'página' : 'páginas'}, {formatBytes(book.fileSize)}
          <span className="block truncate">{book.fileName}</span>
        </p>
        <button type="submit" className={primaryButton}>
          Salvar
        </button>
        {account && !isDownloaded && (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void navigate(`/livro/${book.id}`, { replace: isIOS })}
          >
            <Download aria-hidden className="size-5" />
            Baixar e abrir
          </button>
        )}
        {account && isDownloaded && isInCloud && (
          <button
            type="button"
            className={quietButton}
            onClick={() => void removeDownload(book.id).then(onClose)}
          >
            <HardDrive aria-hidden className="size-5" />
            Tirar deste aparelho
          </button>
        )}
        <button type="button" className={quietButton} onClick={() => setConfirming(true)}>
          <Trash2 aria-hidden className="size-5" />
          Excluir livro
        </button>
      </form>
    </Sheet>
  )
}
