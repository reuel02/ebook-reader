const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50'

export const primaryButton = `${base} bg-accent px-4 text-on-accent`
export const secondaryButton = `${base} border border-line bg-surface px-4 text-ink`
/** Sem respiro lateral próprio: quem usa define o `px`. */
export const quietButton = `${base} text-ink hover:bg-line/50`
export const iconButton =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-ink transition-colors hover:bg-line/50 disabled:opacity-40'
