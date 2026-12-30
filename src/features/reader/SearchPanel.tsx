import { Search } from 'lucide-react'
import { memo, useEffect, useRef } from 'react'
import type { Match } from '@/core/pdf/bookText'
import { snippetOf } from '@/core/text/search'
import { MAX_RESULTS, type BookSearch } from './useBookSearch'

interface SearchPanelProps {
  search: BookSearch
  hasText: boolean
  current: Match | null
  chapterOf: (page: number) => string | undefined
  onSelect: (match: Match) => void
  /** Enter no campo. */
  onSubmit?: () => void
  onEscape?: () => void
}

function statusOf({ progress, matches, isCut }: BookSearch): string {
  if (progress === null) return ''
  const count = `${matches.length} ${matches.length === 1 ? 'resultado' : 'resultados'}`
  if (progress < 1) {
    const percent = `Procurando, ${Math.round(progress * 100)}%`
    return matches.length > 0 ? `${count}. ${percent}` : percent
  }
  if (matches.length === 0) return 'Nenhum resultado neste livro.'
  if (isCut) return `Os primeiros ${MAX_RESULTS} resultados. Escreva mais para afinar a busca.`
  return count
}

/** Busca no livro, com os resultados em contexto. */
export function SearchPanel({
  search,
  hasText,
  current,
  chapterOf,
  onSelect,
  onSubmit,
  onEscape,
}: SearchPanelProps) {
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    input.current?.focus()
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' })
  }, [])

  if (!hasText) {
    return (
      <p className="p-4 text-pretty text-muted">
        Este PDF é uma digitalização: as páginas são imagens, sem texto para procurar.
      </p>
    )
  }
  return (
    <div>
      <form
        role="search"
        className="sticky top-0 z-10 border-b border-line bg-surface p-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault()
          // No celular, tira o teclado da frente dos resultados.
          if (onSubmit) onSubmit()
          else input.current?.blur()
        }}
      >
        <label className="relative block">
          <span className="sr-only">Buscar neste livro</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted"
          />
          <input
            ref={input}
            data-autofocus
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            placeholder="Palavra ou trecho"
            className="min-h-11 w-full rounded-lg border border-line bg-bg pr-3 pl-10 text-base placeholder:text-muted"
            value={search.query}
            onChange={(e) => search.setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || !onEscape) return
              e.preventDefault()
              onEscape()
            }}
          />
        </label>
        <p role="status" className="mt-2 min-h-5 text-sm text-pretty text-muted">
          {statusOf(search)}
        </p>
      </form>
      <ul ref={list} aria-label="Resultados da busca" className="p-2">
        {search.matches.map((match) => (
          <Result
            key={`${match.page}-${match.range[0]}`}
            match={match}
            text={search.text.textOf(match.page)}
            chapter={chapterOf(match.page)}
            isCurrent={match === current}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </div>
  )
}

interface ResultProps {
  match: Match
  text: string
  chapter: string | undefined
  isCurrent: boolean
  onSelect: (match: Match) => void
}

function Result({ match, text, chapter, isCurrent, onSelect }: ResultProps) {
  return (
    // Centenas de resultados: só os que estão à vista são desenhados.
    <li className="border-b border-line [contain-intrinsic-size:auto_6rem] [content-visibility:auto] last:border-0">
      <button
        type="button"
        aria-current={isCurrent ? 'true' : undefined}
        className="w-full rounded-lg px-3 py-3 text-left hover:bg-line/50 aria-[current]:bg-line/50"
        onClick={() => onSelect(match)}
      >
        <SnippetText text={text} range={match.range} />
        <span className="mt-1 block truncate text-sm text-muted">
          Página {match.page}
          {chapter && `, ${chapter}`}
        </span>
      </button>
    </li>
  )
}

/** À parte, para virar a página não refazer centenas de trechos. */
const SnippetText = memo(function SnippetText({
  text,
  range,
}: {
  text: string
  range: [number, number]
}) {
  const { before, match, after } = snippetOf(text, range)
  return (
    <span className="font-serif text-pretty">
      {before}
      <mark className="bg-transparent font-bold text-accent">{match}</mark>
      {after}
    </span>
  )
})
