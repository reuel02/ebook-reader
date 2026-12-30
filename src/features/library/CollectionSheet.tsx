import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  createCollection,
  deleteCollection,
  renameCollection,
  setInCollection,
  type CollectionWithBooks,
} from '@/data/collections'
import { primaryButton, quietButton, secondaryButton } from '@/ui/buttons'
import { field } from '@/ui/field'
import { Sheet } from '@/ui/Sheet'
import { CheckList } from './CheckList'
import { filterAndSort, type LibraryBook } from './libraryView'

interface CollectionSheetProps {
  /** Sem ela, cria uma coleção nova. */
  collection: CollectionWithBooks | undefined
  books: LibraryBook[]
  onSaved: (id: string) => void
  onClose: () => void
}

export function CollectionSheet({ collection, books, onSaved, onClose }: CollectionSheetProps) {
  const [name, setName] = useState(collection?.name ?? '')
  const [chosen, setChosen] = useState<ReadonlySet<string>>(collection?.bookIds ?? new Set())
  const [confirming, setConfirming] = useState(false)
  const items = filterAndSort(books, { query: '', status: 'all', sort: 'title' }).map(
    ({ book }) => ({ id: book.id, label: book.title }),
  )

  const save = async () => {
    const wanted = name.trim()
    const id = collection?.id ?? (await createCollection(wanted)).id
    if (collection) await renameCollection(id, wanted)
    for (const { id: bookId } of items) {
      // Um nome que já existia: os livros marcados se somam aos que já estavam lá.
      if (collection || chosen.has(bookId)) await setInCollection(bookId, id, chosen.has(bookId))
    }
    onSaved(id)
    onClose()
  }

  if (confirming && collection) {
    return (
      <Sheet title="Excluir esta coleção?" onClose={onClose}>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-pretty">
            A coleção <strong>{collection.name}</strong> deixa de existir em todos os seus
            aparelhos. Os livros continuam na biblioteca.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" className={secondaryButton} onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => void deleteCollection(collection.id).then(onClose)}
            >
              Excluir coleção
            </button>
          </div>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title={collection ? 'Editar coleção' : 'Nova coleção'} onClose={onClose}>
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) void save()
        }}
      >
        <label className="text-sm text-muted">
          Nome
          <input
            data-autofocus={collection ? undefined : true}
            className={field}
            maxLength={60}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <fieldset>
          <legend className="text-sm text-muted">Livros</legend>
          <CheckList items={items} chosen={chosen} onChange={setChosen} />
        </fieldset>
        <button type="submit" className={primaryButton} disabled={!name.trim()}>
          Salvar
        </button>
        {collection && (
          <button type="button" className={quietButton} onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden className="size-5" />
            Excluir coleção
          </button>
        )}
      </form>
    </Sheet>
  )
}
