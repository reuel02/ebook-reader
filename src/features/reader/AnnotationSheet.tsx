import { Trash2 } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { readableQuote } from '@/core/annotations/list'
import { updateAnnotation } from '@/data/annotations'
import type { Annotation } from '@/data/schema'
import { primaryButton, quietButton } from '@/ui/buttons'
import { Sheet } from '@/ui/Sheet'
import { ColorPicker } from './ColorPicker'

interface AnnotationSheetProps {
  annotation: Annotation
  /** Abre já no campo de texto, para quem tocou em "Anotar". */
  focusNote: boolean
  onDelete: (annotation: Annotation) => void
  onClose: () => void
}

const SAVE_DELAY = 400

/** Edita cor e nota. O texto é salvo enquanto se digita: fechar nunca perde nada. */
export function AnnotationSheet({
  annotation,
  focusNote,
  onDelete,
  onClose,
}: AnnotationSheetProps) {
  const { id, anchor, page } = annotation
  const [note, setNote] = useState(annotation.note)
  const [color, setColor] = useState(annotation.color)
  const saved = useRef(annotation.note)

  const saveNow = () => {
    if (note === saved.current) return
    saved.current = note
    void updateAnnotation(id, { note })
  }
  const save = useEffectEvent(saveNow)

  useEffect(() => {
    const timer = setTimeout(() => save(), SAVE_DELAY)
    return () => clearTimeout(timer)
  }, [note])

  useEffect(() => {
    const onHide = () => save()
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  const close = () => {
    saveNow()
    // Nota solta sem texto não tem o que guardar.
    if (!anchor && !note.trim()) onDelete({ ...annotation, note: '' })
    onClose()
  }

  return (
    <Sheet title={anchor ? `Destaque, página ${page}` : `Nota, página ${page}`} onClose={close}>
      <form
        className="flex flex-col gap-4 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          close()
        }}
      >
        {anchor && (
          <>
            <blockquote className="line-clamp-4 font-serif text-pretty">
              {readableQuote(anchor.quote)}
            </blockquote>
            <ColorPicker
              action="Mudar para"
              selected={color}
              onPick={(next) => {
                setColor(next)
                void updateAnnotation(id, { color: next })
              }}
            />
          </>
        )}
        <label className="text-sm text-muted">
          Nota
          <textarea
            data-autofocus={focusNote || undefined}
            rows={4}
            className="mt-1.5 w-full resize-none rounded-lg border border-line bg-bg p-3 text-base text-ink"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            className={quietButton}
            onClick={() => {
              saveNow()
              onDelete({ ...annotation, note })
              onClose()
            }}
          >
            <Trash2 aria-hidden className="size-5" />
            Excluir
          </button>
          <button type="submit" className={primaryButton}>
            Concluir
          </button>
        </div>
      </form>
    </Sheet>
  )
}
