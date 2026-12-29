import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { deleteBook, updateBook } from '@/data/books'
import type { Book, BookStatus } from '@/data/schema'
import { primaryButton, quietButton, secondaryButton } from '@/ui/buttons'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { formatBytes } from './format'

const statusOptions = [
  { value: 'unread', label: 'Não lido' },
  { value: 'reading', label: 'Lendo' },
  { value: 'finished', label: 'Concluído' },
] as const satisfies { value: BookStatus; label: string }[]

const field = 'mt-1.5 min-h-11 w-full rounded-lg border border-line bg-bg px-3 text-base text-ink'

export function BookSheet({ book, onClose }: { book: Book; onClose: () => void }) {
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author)
  const [status, setStatus] = useState<BookStatus>(book.status)
  const [confirming, setConfirming] = useState(false)

  if (confirming) {
    return (
      <Sheet title="Excluir este livro?" onClose={onClose}>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-pretty">
            O PDF de <strong>{book.title}</strong> será apagado deste aparelho. Seu progresso fica
            guardado: se você adicionar o mesmo arquivo de novo, volta ao ponto em que estava.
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
        <button type="button" className={quietButton} onClick={() => setConfirming(true)}>
          <Trash2 aria-hidden className="size-5" />
          Excluir livro
        </button>
      </form>
    </Sheet>
  )
}
