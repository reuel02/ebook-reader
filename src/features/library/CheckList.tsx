interface CheckListProps {
  items: readonly { id: string; label: string }[]
  chosen: ReadonlySet<string>
  onChange: (chosen: Set<string>) => void
}

/** Lista de opções em que dá para marcar várias. */
export function CheckList({ items, chosen, onChange }: CheckListProps) {
  return (
    <ul>
      {items.map(({ id, label }) => (
        <li key={id}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-accent">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-accent"
              checked={chosen.has(id)}
              onChange={(e) => {
                const next = new Set(chosen)
                if (e.target.checked) next.add(id)
                else next.delete(id)
                onChange(next)
              }}
            />
            <span className="min-w-0 py-1">{label}</span>
          </label>
        </li>
      ))}
    </ul>
  )
}
