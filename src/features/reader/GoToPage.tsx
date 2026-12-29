import { useState } from 'react'
import { primaryButton } from '@/ui/buttons'
import { Sheet } from '@/ui/Sheet'

interface GoToPageProps {
  pageCount: number
  onGo: (page: number) => void
  onClose: () => void
}

export function GoToPage({ pageCount, onGo, onClose }: GoToPageProps) {
  const [value, setValue] = useState('')
  const page = Number(value)
  const isValid = Number.isInteger(page) && page >= 1 && page <= pageCount

  return (
    <Sheet title="Ir para a página" onClose={onClose}>
      <form
        className="flex items-end gap-3 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (isValid) onGo(page)
        }}
      >
        <label className="flex-1 text-sm text-muted">
          Página de 1 a {pageCount}
          <input
            data-autofocus
            inputMode="numeric"
            autoComplete="off"
            className="mt-1.5 min-h-11 w-full rounded-lg border border-line bg-bg px-3 text-lg text-ink tabular-nums"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <button type="submit" className={primaryButton} disabled={!isValid}>
          Ir
        </button>
      </form>
    </Sheet>
  )
}
