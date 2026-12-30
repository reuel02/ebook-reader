import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { iconButton } from './buttons'

interface SheetProps {
  title: string
  onClose: () => void
  /** Altura fixa, para o conteúdo que muda de tamanho não mexer no painel. */
  isTall?: boolean
  children: ReactNode
}

/**
 * Painel modal: sobe de baixo no celular e fica centralizado em telas largas.
 * O <dialog> nativo cuida do foco, da tecla Esc e de travar o resto da página.
 * Marque com `data-autofocus` o campo que deve receber o foco ao abrir.
 */
export function Sheet({ title, onClose, isTall = false, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    // O autoFocus do React age antes de o painel abrir e se perde.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      className="sheet fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-hidden rounded-t-2xl bg-surface text-ink md:inset-0 md:m-auto md:h-fit md:max-w-md md:rounded-2xl"
    >
      <div className={`flex max-h-[85dvh] flex-col ${isTall ? 'h-[85dvh]' : ''}`}>
        <header className="flex items-center justify-between gap-2 border-b border-line py-1 pr-1 pl-4">
          <h2 id={titleId} className="font-serif text-lg font-medium">
            {title}
          </h2>
          <button type="button" className={iconButton} aria-label="Fechar" onClick={onClose}>
            <X aria-hidden />
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </div>
    </dialog>
  )
}
