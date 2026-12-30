import { useLiveQuery } from 'dexie-react-hooks'
import { Download, Ellipsis, Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { rememberOpenBook } from '@/app/lastBook'
import { isInstalled, isIOS } from '@/app/platform'
import { UpdateNotice } from '@/app/UpdateNotice'
import { isCloudConfigured } from '@/cloud/client'
import { useCloudState } from '@/cloud/state'
import { CloudButton } from '@/features/cloud/CloudButton'
import { timeLeft } from '@/core/reader/pace'
import { usePace } from '@/features/reader/useReadingTime'
import { ThemePicker } from '@/features/settings/ThemePicker'
import { setPrefs, usePrefs } from '@/features/settings/prefs'
import { listCollections, type CollectionWithBooks } from '@/data/collections'
import { db } from '@/data/db'
import type { BookStatus } from '@/data/schema'
import { iconButton, primaryButton } from '@/ui/buttons'
import { BackupSection } from './BackupSection'
import { BookSheet } from './BookSheet'
import { CollectionBar } from './CollectionBar'
import { CollectionSheet } from './CollectionSheet'
import { Cover } from './Cover'
import { formatBytes } from './format'
import { ImportList } from './ImportList'
import { dismissImports, enqueueFiles } from './importQueue'
import {
  bookToContinue,
  buildLibrary,
  filterAndSort,
  type LibraryBook,
  type SortOrder,
} from './libraryView'
import { ReadingStats } from './ReadingStats'

const statusFilters: { value: BookStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'reading', label: 'Lendo' },
  { value: 'unread', label: 'Não lidos' },
  { value: 'finished', label: 'Concluídos' },
]

const sortOptions: { value: SortOrder; label: string }[] = [
  { value: 'recent', label: 'Recentes' },
  { value: 'title', label: 'Título' },
  { value: 'progress', label: 'Progresso' },
]

const NO_COLLECTIONS: CollectionWithBooks[] = []

export function LibraryPage() {
  const library = useLiveQuery(async () => {
    const [books, positions, fileIds] = await Promise.all([
      db.books.toArray(),
      db.positions.toArray(),
      db.files.toCollection().primaryKeys(),
    ])
    return buildLibrary(books, positions, fileIds)
  })
  const collections = useLiveQuery(listCollections) ?? NO_COLLECTIONS
  const { sort } = usePrefs()
  const { account } = useCloudState()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<BookStatus | 'all'>('all')
  const [collectionId, setCollectionId] = useState<string | null>(null)
  const [editing, setEditing] = useState<'new' | 'current' | null>(null)
  // Uma coleção excluída, aqui ou em outro aparelho, deixa de filtrar.
  const collection = collections.find((c) => c.id === collectionId)
  const [selected, setSelected] = useState<LibraryBook | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    rememberOpenBook(null)
    document.title = 'Marginália'
    return dismissImports
  }, [])

  const isDragging = useFileDrop()
  const pickFiles = () => fileInput.current?.click()

  const isEmpty = library?.length === 0
  const shown = library ? filterAndSort(library, { query, status, sort, only: collection?.bookIds }) : []
  const current = library && !query && !collection && status === 'all' ? bookToContinue(library) : undefined
  const totalSize = library?.reduce((sum, b) => sum + (b.isDownloaded ? b.book.fileSize : 0), 0) ?? 0

  return (
    <main className="mx-auto min-h-dvh max-w-6xl px-[max(1rem,env(safe-area-inset-left))] pt-[env(safe-area-inset-top)] pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between gap-4 py-3">
        <h1 className="font-serif text-2xl font-medium">Marginália</h1>
        <div className="flex items-center gap-1">
          <CloudButton />
          <ThemePicker compact />
        </div>
      </header>

      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        data-testid="file-input"
        onChange={(e) => {
          enqueueFiles(e.target.files ?? [])
          e.target.value = ''
        }}
      />

      <UpdateNotice />
      <InstallNotice />
      <ImportList />

      {isEmpty && (
        <section className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-5 text-center">
          <h2 className="font-serif text-2xl text-balance">Sua estante está vazia</h2>
          <p className="text-pretty text-muted">
            Adicione seus livros em PDF. Eles ficam guardados neste aparelho e abrem mesmo sem
            internet.
          </p>
          <button type="button" className={primaryButton} onClick={pickFiles}>
            <Plus aria-hidden className="size-5" />
            Adicionar PDFs
          </button>
          {isCloudConfigured && !account && (
            <p className="text-pretty text-muted">
              Já tem livros em outro aparelho? Toque na nuvem, no alto da tela, e entre na sua conta.
            </p>
          )}
          <p className="hidden text-sm text-muted md:block">Ou arraste os arquivos para cá.</p>
        </section>
      )}

      {current && <ContinueReading item={current} />}
      {library && <ReadingStats />}

      {library && !isEmpty && (
        <div className="mt-8">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <label className="relative md:w-72">
              <span className="sr-only">Buscar na biblioteca</span>
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                placeholder="Buscar título ou autor"
                className="min-h-11 w-full rounded-lg border border-line bg-surface pr-3 pl-10 text-base placeholder:text-muted"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-muted">
                Mostrar
                <select
                  className="min-h-11 rounded-lg border border-line bg-surface px-2 text-base text-ink"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as BookStatus | 'all')}
                >
                  {statusFilters.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-muted">
                Ordem
                <select
                  className="min-h-11 rounded-lg border border-line bg-surface px-2 text-base text-ink"
                  value={sort}
                  onChange={(e) => setPrefs({ sort: e.target.value as SortOrder })}
                >
                  {sortOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <CollectionBar
            collections={collections}
            current={collection}
            onChange={setCollectionId}
            onCreate={() => setEditing('new')}
            onEdit={() => setEditing('current')}
          />

          {shown.length === 0 ? (
            <p className="mt-12 text-center text-muted">
              {collection?.bookIds.size === 0
                ? 'Esta coleção ainda não tem livros.'
                : 'Nenhum livro encontrado.'}
            </p>
          ) : (
            <ul
              aria-label="Livros"
              className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] gap-x-4 gap-y-5 md:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] md:gap-x-6 md:gap-y-8"
            >
              {shown.map((item) => (
                <BookCard key={item.book.id} item={item} onDetails={() => setSelected(item)} />
              ))}
            </ul>
          )}

          <p className="mt-10 text-sm text-muted">
            {library.length} {library.length === 1 ? 'livro' : 'livros'}, {formatBytes(totalSize)} neste
            aparelho
          </p>
        </div>
      )}

      {library && <BackupSection canExport={!isEmpty} />}

      {library && !isEmpty && (
        <button
          type="button"
          className={`${primaryButton} fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] min-h-14 shadow-lg`}
          onClick={pickFiles}
        >
          <Plus aria-hidden className="size-5" />
          Adicionar
        </button>
      )}

      {isDragging && (
        <div className="pointer-events-none fixed inset-3 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-bg/90">
          <p className="font-serif text-2xl">Solte os PDFs aqui</p>
        </div>
      )}

      {selected && (
        <BookSheet
          key={selected.book.id}
          item={selected}
          collections={collections}
          onClose={() => setSelected(null)}
        />
      )}
      {editing && library && (editing === 'new' || collection) && (
        <CollectionSheet
          collection={editing === 'new' ? undefined : collection}
          books={library}
          onSaved={setCollectionId}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  )
}

function progressLabel({ book, percent }: LibraryBook): string {
  if (book.status === 'finished') return 'Concluído'
  return percent === null || book.status === 'unread' ? 'Não lido' : `${percent}%`
}

function BookCard({ item, onDetails }: { item: LibraryBook; onDetails: () => void }) {
  const { book } = item
  return (
    <li className="flex min-w-0 flex-col">
      {/* No iPhone, sem entrada no histórico o gesto de voltar da borda não fecha o livro. */}
      <Link to={`/livro/${book.id}`} replace={isIOS} className="rounded-sm">
        <Cover item={item} />
        <span className="mt-2 line-clamp-2 text-sm/snug">{book.title}</span>
      </Link>
      <div className="mt-auto flex items-center justify-between text-sm text-muted">
        <span className="flex items-center gap-1">
          {progressLabel(item)}
          {!item.isDownloaded && (
            <Download role="img" aria-label="Não baixado neste aparelho" className="size-4" />
          )}
        </span>
        <button
          type="button"
          className={`${iconButton} -mr-3 text-muted`}
          aria-label={`Detalhes de ${book.title}`}
          onClick={onDetails}
        >
          <Ellipsis aria-hidden className="size-5" />
        </button>
      </div>
    </li>
  )
}

function ContinueReading({ item }: { item: LibraryBook }) {
  const { book } = item
  const pace = usePace(book.id)
  return (
    <section aria-label="Continuar lendo" className="mt-6">
      <Link
        to={`/livro/${book.id}`}
        replace={isIOS}
        className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 md:max-w-xl"
      >
        <div className="w-20 shrink-0 md:w-24">
          <Cover item={item} />
        </div>
        <div className="min-w-0">
          <p className="line-clamp-3 font-serif text-xl/snug font-medium text-balance">{book.title}</p>
          {book.author && <p className="mt-1 truncate text-muted">{book.author}</p>}
          <p className="mt-3 text-sm text-muted">
            Página {item.page} de {book.pageCount}, {item.percent}%
            {pace !== null && (
              <span className="block">
                Tempo restante: {timeLeft(item.page, book.pageCount, pace)}
              </span>
            )}
          </p>
          <p className="mt-1 font-medium text-accent">Continuar lendo</p>
        </div>
      </Link>
    </section>
  )
}

/**
 * No iPhone, o app instalado e o Safari guardam os dados separados. Avisar
 * antes evita que os livros fiquem presos no navegador.
 */
function InstallNotice() {
  if (!isIOS || isInstalled()) return null
  return (
    <section className="mt-3 rounded-xl border border-line bg-surface p-4">
      <h2 className="font-medium">Instale antes de adicionar livros</h2>
      <p className="mt-1 text-sm text-pretty text-muted">
        No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. O app instalado
        guarda os livros separado do Safari, e o Safari pode apagá-los depois de uma semana sem uso.
      </p>
    </section>
  )
}

function useFileDrop(): boolean {
  const [isDragging, setIsDragging] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const controller = new AbortController()
    const on = (type: 'dragenter' | 'dragleave' | 'dragover' | 'drop', fn: (e: DragEvent) => void) =>
      window.addEventListener(
        type,
        (e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          fn(e)
        },
        { signal: controller.signal },
      )
    on('dragover', () => {})
    on('dragenter', () => {
      depth++
      setIsDragging(true)
    })
    on('dragleave', () => {
      depth--
      if (depth <= 0) setIsDragging(false)
    })
    on('drop', (e) => {
      depth = 0
      setIsDragging(false)
      enqueueFiles(e.dataTransfer?.files ?? [])
    })
    return () => controller.abort()
  }, [])

  return isDragging
}
