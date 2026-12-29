import type { Annotation, Book } from '@/data/schema'
import { compareAnnotations, readableQuote } from './list'

const colorNames = { yellow: 'amarelo', green: 'verde', blue: 'azul', pink: 'rosa' } as const

/** Evita que um trecho do livro seja lido como formatação do Markdown. */
const escape = (text: string) =>
  text.replace(/([\\`*_[\]<>])/g, '\\$1').replace(/^(\s*)([#+-]|\d+[.)])(\s)/gm, '$1\\$2$3')

export function annotationsToMarkdown(
  book: Pick<Book, 'title' | 'author'>,
  annotations: readonly Annotation[],
  chapterOf: (page: number) => string | undefined,
): string {
  const lines = [`# ${escape(book.title)}`, '']
  if (book.author) lines.push(escape(book.author), '')

  let chapter: string | undefined
  for (const annotation of [...annotations].sort(compareAnnotations)) {
    const current = chapterOf(annotation.page)
    if (current && current !== chapter) {
      lines.push(`## ${escape(current)}`, '')
      chapter = current
    }
    const note = annotation.note.trim()
    if (annotation.type === 'bookmark') {
      lines.push(`**Marcador**, página ${annotation.page}`, '')
      continue
    }
    if (annotation.anchor) {
      const color = annotation.color ? `, ${colorNames[annotation.color]}` : ''
      lines.push(
        `> ${escape(readableQuote(annotation.anchor.quote))}`,
        '',
        `Página ${annotation.page}${color}`,
        '',
      )
      if (note) lines.push(`**Nota:** ${escape(note)}`, '')
    } else if (note) {
      lines.push(`**Nota**, página ${annotation.page}: ${escape(note)}`, '')
    }
  }
  return lines.join('\n').trimEnd() + '\n'
}
