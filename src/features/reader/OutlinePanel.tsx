import { useEffect, useRef } from 'react'
import { currentEntry, type OutlineEntry } from '@/core/pdf/outline'

interface OutlinePanelProps {
  entries: OutlineEntry[] | null
  page: number
  onSelect: (page: number) => void
}

export function OutlinePanel({ entries, page, onSelect }: OutlinePanelProps) {
  const active = entries ? currentEntry(entries, page) : undefined
  const activeRef = useRef<HTMLButtonElement>(null)
  const isReady = entries !== null

  useEffect(() => {
    if (isReady) activeRef.current?.scrollIntoView({ block: 'center' })
  }, [isReady])

  if (!entries) return <p className="p-4 text-muted">Lendo o sumário…</p>
  if (entries.length === 0) {
    return (
      <p className="p-4 text-pretty text-muted">
        Este PDF não traz sumário. Use “Ir para a página” ou a barra de navegação.
      </p>
    )
  }
  return (
    <ol className="p-2">
      {entries.map((entry) => (
        <li key={entry.id}>
          <button
            type="button"
            ref={entry === active ? activeRef : undefined}
            aria-current={entry === active ? 'location' : undefined}
            className="flex min-h-11 w-full items-center justify-between gap-4 rounded-lg px-3 py-2 text-left hover:bg-line/50 aria-[current]:font-semibold aria-[current]:text-accent"
            style={{ paddingLeft: `${0.75 + Math.min(entry.level, 4)}rem` }}
            onClick={() => onSelect(entry.page!)}
          >
            <span>{entry.title}</span>
            <span className="text-sm text-muted tabular-nums">{entry.page}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}
