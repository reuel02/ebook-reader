const JUNK_TITLE = /^(untitled|sem t[ií]tulo|document\d*|documento\d*|title|pdf|book|layout \d+|slide \d+)$/i
const FILE_LIKE = /\.(pdf|docx?|indd|qxd|tex|rtf|odt|pages|epub|html?)$/i

export function titleFromFileName(fileName: string): string {
  const name = fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name || 'Livro sem título'
}

/** Usa o título dos metadados só quando ele parece um título de verdade. */
export function chooseTitle(metaTitle: unknown, fileName: string): string {
  if (typeof metaTitle !== 'string') return titleFromFileName(fileName)
  const title = metaTitle.replace(/\s+/g, ' ').trim()
  const isJunk =
    title.length < 2 ||
    title.startsWith('Microsoft Word') ||
    JUNK_TITLE.test(title) ||
    FILE_LIKE.test(title) ||
    title.includes('\uFFFD')
  return isJunk ? titleFromFileName(fileName) : title
}

export function chooseAuthor(metaAuthor: unknown): string {
  if (typeof metaAuthor !== 'string') return ''
  const author = metaAuthor.replace(/\s+/g, ' ').trim()
  return /^(unknown|desconhecido|user|usu[aá]rio|admin(istrator|istrador)?|author|autor)$/i.test(author)
    ? ''
    : author
}
