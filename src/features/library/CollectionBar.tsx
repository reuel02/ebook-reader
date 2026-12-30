import { FolderPlus, Pencil } from 'lucide-react'
import type { CollectionWithBooks } from '@/data/collections'
import { iconButton, quietButton } from '@/ui/buttons'

interface CollectionBarProps {
  collections: CollectionWithBooks[]
  current: CollectionWithBooks | undefined
  onChange: (id: string | null) => void
  onCreate: () => void
  onEdit: () => void
}

/** Escolhe a coleção à vista. Numa tela estreita, a faixa corre para o lado. */
export function CollectionBar({
  collections,
  current,
  onChange,
  onCreate,
  onEdit,
}: CollectionBarProps) {
  if (collections.length === 0) {
    return (
      <button
        type="button"
        className={`${quietButton} mt-2 -ml-3 px-3 text-muted!`}
        onClick={onCreate}
      >
        <FolderPlus aria-hidden className="size-5" />
        Criar uma coleção
      </button>
    )
  }
  const options = [
    { id: null, label: 'Todos os livros' },
    ...collections.map((c) => ({ id: c.id, label: `${c.name} (${c.bookIds.size})` })),
  ]
  return (
    <div className="mt-3 flex items-center gap-1">
      <fieldset className="min-w-0 flex-1 md:flex-initial">
        <legend className="sr-only">Coleção</legend>
        <div className="flex gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
          {options.map(({ id, label }) => (
            <label
              key={id ?? 'all'}
              className="flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border border-line bg-surface px-4 whitespace-nowrap has-checked:border-ink has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-accent"
            >
              <input
                type="radio"
                name="collection"
                className="sr-only"
                checked={id === (current?.id ?? null)}
                onChange={() => onChange(id)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {current && (
        <button
          type="button"
          className={iconButton}
          aria-label={`Editar a coleção ${current.name}`}
          onClick={onEdit}
        >
          <Pencil aria-hidden className="size-5" />
        </button>
      )}
      <button type="button" className={iconButton} aria-label="Nova coleção" onClick={onCreate}>
        <FolderPlus aria-hidden className="size-5" />
      </button>
    </div>
  )
}
