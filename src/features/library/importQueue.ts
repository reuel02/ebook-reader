import { useSyncExternalStore } from 'react'
import { importErrorMessage, importPdf } from './importPdf'

export type ImportStatus = 'waiting' | 'working' | 'done' | 'notice' | 'error'

export interface ImportItem {
  id: number
  name: string
  status: ImportStatus
  message: string
}

// Fica fora do React para a importação continuar se a tela mudar.
let items: ImportItem[] = []
let pending: { id: number; file: File }[] = []
let running = false
let nextId = 1
const listeners = new Set<() => void>()

function change(next: ImportItem[]) {
  items = next
  listeners.forEach((notify) => notify())
}

const patch = (id: number, changes: Partial<ImportItem>) =>
  change(items.map((item) => (item.id === id ? { ...item, ...changes } : item)))

export function enqueueFiles(files: Iterable<File>): void {
  const added = Array.from(files, (file) => ({ id: nextId++, file }))
  if (added.length === 0) return
  pending.push(...added)
  change([
    ...items.filter((i) => i.status === 'waiting' || i.status === 'working'),
    ...added.map(({ id, file }) => ({
      id,
      name: file.name,
      status: 'waiting' as const,
      message: 'Na fila',
    })),
  ])
  void run()
}

export const dismissImports = () =>
  change(items.filter((i) => i.status === 'waiting' || i.status === 'working'))

async function run() {
  if (running) return
  running = true
  while (pending.length > 0) {
    const [job, ...rest] = pending
    pending = rest
    const { id, file } = job!
    patch(id, { status: 'working', message: 'Preparando…' })
    try {
      const result = await importPdf(file, (fraction) =>
        patch(id, { message: `Preparando… ${Math.round(fraction * 100)}%` }),
      )
      if (result.kind === 'duplicate') {
        patch(id, { status: 'notice', message: `Você já tem este livro: “${result.title}”.` })
      } else if (!result.hasText) {
        patch(id, {
          status: 'notice',
          message:
            'Adicionado. Este PDF é digitalizado (só imagens): dá para ler as páginas, mas não selecionar texto.',
        })
      } else {
        patch(id, {
          status: 'done',
          message:
            result.kind === 'restored' ? 'De volta à biblioteca, no ponto em que estava.' : 'Adicionado.',
        })
      }
    } catch (error) {
      console.error('Falha ao importar', error)
      patch(id, { status: 'error', message: importErrorMessage(error) })
    }
  }
  running = false
  // Pede ao navegador para não apagar os livros quando faltar espaço.
  await navigator.storage?.persist?.().catch(() => false)
}

const subscribe = (notify: () => void) => {
  listeners.add(notify)
  return () => listeners.delete(notify)
}

export const useImports = () => useSyncExternalStore(subscribe, () => items)
