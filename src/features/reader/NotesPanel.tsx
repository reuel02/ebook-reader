import { Bookmark, Pencil, Plus, Share, StickyNote } from 'lucide-react'
import { useState } from 'react'
import {
  compareAnnotations,
  matchesFilter,
  readableQuote,
  type AnnotationFilter,
} from '@/core/annotations/list'
import type { Annotation } from '@/data/schema'
import { iconButton, secondaryButton } from '@/ui/buttons'
import { highlightColors } from './ColorPicker'

interface NotesPanelProps {
  annotations: Annotation[]
  chapterOf: (page: number) => string | undefined
  onSelect: (annotation: Annotation) => void
  onEdit: (annotation: Annotation) => void
  onAddNote: () => void
  onExport: () => void
}

const filters: { value: AnnotationFilter; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'highlights', label: 'Destaques' },
  { value: 'notes', label: 'Notas' },
  { value: 'bookmarks', label: 'Marcadores' },
]

export function NotesPanel({
  annotations,
  chapterOf,
  onSelect,
  onEdit,
  onAddNote,
  onExport,
}: NotesPanelProps) {
  const [filter, setFilter] = useState<AnnotationFilter>('all')
  const shown = annotations.filter((a) => matchesFilter(a, filter)).sort(compareAnnotations)

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={secondaryButton} onClick={onAddNote}>
          <Plus aria-hidden className="size-5" />
          Nota
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled={annotations.length === 0}
          onClick={onExport}
        >
          <Share aria-hidden className="size-5" />
          Exportar
        </button>
      </div>

      {annotations.length === 0 ? (
        <p className="py-6 text-pretty text-muted">
          Nada por aqui ainda. Selecione um texto para destacar, toque na fita no canto superior para
          marcar a página ou adicione uma nota.
        </p>
      ) : (
        <>
          <label className="flex items-center justify-between gap-3 text-sm text-muted">
            Mostrar
            <select
              className="min-h-11 flex-1 rounded-lg border border-line bg-surface px-2 text-base text-ink"
              value={filter}
              onChange={(e) => setFilter(e.target.value as AnnotationFilter)}
            >
              {filters.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label} ({annotations.filter((a) => matchesFilter(a, value)).length})
                </option>
              ))}
            </select>
          </label>
          {shown.length === 0 && <p className="py-6 text-muted">Nada neste filtro.</p>}
          <ul aria-label="Anotações do livro" className="flex flex-col">
            {shown.map((annotation) => (
              <NoteItem
                key={annotation.id}
                annotation={annotation}
                chapter={chapterOf(annotation.page)}
                onSelect={() => onSelect(annotation)}
                onEdit={() => onEdit(annotation)}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

interface NoteItemProps {
  annotation: Annotation
  chapter: string | undefined
  onSelect: () => void
  onEdit: () => void
}

function NoteItem({ annotation, chapter, onSelect, onEdit }: NoteItemProps) {
  const { type, anchor, color, note, page } = annotation
  const swatch = highlightColors.find((c) => c.value === color)
  return (
    <li className="flex items-start gap-1 border-b border-line last:border-0">
      <button
        type="button"
        className="flex min-h-11 min-w-0 flex-1 gap-3 rounded-lg py-3 text-left"
        onClick={onSelect}
      >
        {swatch ? (
          <span
            role="img"
            aria-label={`Destaque ${swatch.label.toLowerCase()}`}
            className={`w-1.5 shrink-0 rounded-full ${swatch.className}`}
          />
        ) : type === 'bookmark' ? (
          <Bookmark role="img" aria-label="Marcador" className="size-5 shrink-0 text-accent" />
        ) : (
          <StickyNote role="img" aria-label="Nota" className="size-5 shrink-0 text-accent" />
        )}
        <span className="min-w-0 flex-1">
          {anchor && (
            <span className="line-clamp-4 font-serif">{readableQuote(anchor.quote)}</span>
          )}
          {note.trim() && (
            <span className={`block whitespace-pre-line ${anchor ? 'mt-1' : ''}`}>{note}</span>
          )}
          <span
            className={`block truncate text-sm text-muted ${type === 'bookmark' ? 'leading-5' : 'mt-1'}`}
          >
            Página {page}
            {chapter && `, ${chapter}`}
          </span>
        </span>
      </button>
      {type !== 'bookmark' && (
        <button
          type="button"
          className={`${iconButton} mt-1 text-muted`}
          aria-label={anchor ? 'Editar destaque' : 'Editar nota'}
          onClick={onEdit}
        >
          <Pencil aria-hidden className="size-5" />
        </button>
      )}
    </li>
  )
}
