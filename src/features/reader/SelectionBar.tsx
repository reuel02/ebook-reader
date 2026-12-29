import { Check, Copy, StickyNote } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { HighlightColor } from '@/data/schema'
import { iconButton } from '@/ui/buttons'
import { ColorPicker } from './ColorPicker'

interface SelectionBarProps {
  onHighlight: (range: Range, color: HighlightColor) => void
  onNote: (range: Range) => void
}

function selectedRange(): Range | null {
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed || !selection.toString().trim()) return null
  const range = selection.getRangeAt(0)
  const node = range.startContainer
  const element = node instanceof Element ? node : node.parentElement
  return element?.closest('.textLayer') ? range.cloneRange() : null
}

/**
 * Ações para o texto selecionado. Fica fixa embaixo porque, no celular, o menu
 * do sistema aparece junto da seleção e não pode ser desligado.
 */
export function SelectionBar({ onHighlight, onNote }: SelectionBarProps) {
  const [range, setRange] = useState<Range | null>(null)
  const [copied, setCopied] = useState(false)
  // O iPhone desfaz a seleção no meio do toque; a barra precisa durar até o clique.
  const isPressed = useRef(false)

  useEffect(() => {
    const update = () => {
      if (isPressed.current) return
      setRange(selectedRange())
      setCopied(false)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const release = () => {
      if (!isPressed.current) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        isPressed.current = false
        if (!selectedRange()) setRange(null)
      }, 400)
    }
    const controller = new AbortController()
    const { signal } = controller
    document.addEventListener('selectionchange', update, { signal })
    document.addEventListener('pointerup', release, { signal })
    document.addEventListener('pointercancel', release, { signal })
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [])

  if (!range) return null

  const finish = (action: (range: Range) => void) => {
    action(range)
    isPressed.current = false
    document.getSelection()?.removeAllRanges()
    setRange(null)
  }

  return (
    <div
      role="toolbar"
      aria-label="Texto selecionado"
      className="absolute inset-x-2 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex w-fit items-center rounded-xl border border-line bg-surface p-1 shadow-lg select-none"
      onPointerDown={(e) => {
        // Tocar na barra não pode desfazer a seleção.
        e.preventDefault()
        isPressed.current = true
      }}
    >
      <ColorPicker
        action="Destacar em"
        onPick={(color) => finish((r) => onHighlight(r, color))}
      />
      <span aria-hidden className="mx-1 h-6 w-px bg-line" />
      <button
        type="button"
        className={iconButton}
        aria-label="Anotar"
        onClick={() => finish(onNote)}
      >
        <StickyNote aria-hidden className="size-5" />
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={copied ? 'Copiado' : 'Copiar'}
        onClick={() => {
          navigator.clipboard.writeText(range.toString().trim()).then(
            () => setCopied(true),
            () => {},
          )
        }}
      >
        {copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
      </button>
    </div>
  )
}
