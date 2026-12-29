import type { ReactNode } from 'react'

export function Message({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center text-muted">
      {title && <h1 className="font-serif text-2xl text-balance text-ink">{title}</h1>}
      <div className="flex flex-col items-center gap-6 text-pretty">{children}</div>
    </div>
  )
}
