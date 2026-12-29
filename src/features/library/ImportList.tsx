import { AlertCircle, Check, Info, LoaderCircle, X } from 'lucide-react'
import { iconButton } from '@/ui/buttons'
import { dismissImports, useImports, type ImportStatus } from './importQueue'

const icons: Record<ImportStatus, typeof Check> = {
  waiting: LoaderCircle,
  working: LoaderCircle,
  done: Check,
  notice: Info,
  error: AlertCircle,
}

export function ImportList() {
  const items = useImports()
  const busy = items.some((i) => i.status === 'waiting' || i.status === 'working')

  return (
    <div role="status" aria-label="Livros sendo adicionados">
      {items.length > 0 && (
        <section className="mt-6 rounded-xl border border-line bg-surface">
          <div className="flex min-h-11 items-center justify-between pl-4">
            <h2 className="font-medium">{busy ? 'Adicionando livros' : 'Resultado'}</h2>
            {!busy && (
              <button
                type="button"
                className={iconButton}
                aria-label="Fechar resultado"
                onClick={dismissImports}
              >
                <X aria-hidden />
              </button>
            )}
          </div>
          <ul className="max-h-64 overflow-y-auto border-t border-line px-4 py-1">
            {items.map(({ id, name, status, message }) => {
              const Icon = icons[status]
              return (
                <li key={id} className="flex gap-3 py-2">
                  <Icon
                    aria-hidden
                    className={`mt-0.5 size-5 shrink-0 ${status === 'error' ? 'text-accent' : 'text-muted'} ${status === 'working' ? 'motion-safe:animate-spin' : ''}`}
                  />
                  <div className="min-w-0">
                    <p className="truncate">{name}</p>
                    <p className={`text-sm ${status === 'error' ? 'text-accent' : 'text-muted'}`}>
                      {message}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
