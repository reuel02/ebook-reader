import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { primaryButton } from '@/ui/buttons'

function selectedText(): string {
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed) return ''
  const node = selection.anchorNode
  const element = node instanceof Element ? node : node?.parentElement
  return element?.closest('.textLayer') ? selection.toString().trim() : ''
}

/**
 * Ações para o texto selecionado. Fica fixa embaixo porque, no celular, o menu
 * do sistema aparece junto da seleção e não pode ser desligado.
 */
export function SelectionBar() {
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const update = () => {
      setText(selectedText())
      setCopied(false)
    }
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [])

  if (!text) return null
  return (
    <div
      role="toolbar"
      aria-label="Texto selecionado"
      className="absolute inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface p-2 pl-4 shadow-lg select-none"
      // Tocar na barra não pode desfazer a seleção.
      onPointerDown={(e) => e.preventDefault()}
    >
      <p className="min-w-0 flex-1 truncate font-serif">{text}</p>
      <button
        type="button"
        className={primaryButton}
        onClick={() => {
          navigator.clipboard.writeText(text).then(
            () => setCopied(true),
            () => {},
          )
        }}
      >
        {copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
        {copied ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  )
}
