import type { PDFDocumentProxy } from 'pdfjs-dist'
import { findFurniture } from '@/core/reflow/furniture'
import { findAll, foldText } from '@/core/text/search'
import { loadLinesBetween, loadTextLines } from './pageLines'

export interface StoredPage {
  page: number
  text: string
  /** Cabeçalho, rodapé e número da página. */
  furniture: [number, number][]
}

/** Onde o texto lido fica guardado entre uma abertura e outra. */
export interface PageStore {
  load: () => Promise<StoredPage[]>
  save: (pages: StoredPage[]) => Promise<void>
}

export interface Match {
  page: number
  range: [number, number]
}

/** Páginas lidas do PDF de cada vez. */
const CHUNK = 10
/** Páginas vizinhas que revelam cabeçalhos repetidos. */
const NEIGHBOURS = 2

/** Texto do livro inteiro, para busca. É lido do PDF uma vez só, conforme o uso. */
export class BookText {
  private pages = new Map<number, StoredPage>()
  /** Só o texto: guardar também as posições de um livro inteiro pesaria na memória. */
  private folded = new Map<number, string>()
  private stored: Promise<void> | undefined

  constructor(
    private doc: PDFDocumentProxy,
    private pageCount: number,
    private store: PageStore,
  ) {}

  textOf(page: number): string {
    return this.pages.get(page)?.text ?? ''
  }

  /**
   * Procura do começo ao fim, entregando os resultados por partes, para a tela
   * mostrar os primeiros enquanto o resto do livro é lido.
   */
  async *search(query: string): AsyncGenerator<{ matches: Match[]; upTo: number }> {
    this.stored ??= this.store.load().then(
      (pages) => pages.forEach((page) => this.pages.set(page.page, page)),
      () => {},
    )
    await this.stored
    for (let first = 1; first <= this.pageCount; first += CHUNK) {
      const last = Math.min(this.pageCount, first + CHUNK - 1)
      await this.read(first, last)
      const matches: Match[] = []
      for (let page = first; page <= last; page++) matches.push(...this.matchesOn(page, query))
      yield { matches, upTo: last }
    }
  }

  private matchesOn(page: number, query: string): Match[] {
    const { text, furniture } = this.pages.get(page)!
    let folded = this.folded.get(page)
    if (!folded) {
      folded = foldText(text).text
      this.folded.set(page, folded)
    }
    if (!folded.includes(query)) return []
    return findAll(foldText(text), query)
      .filter(([from, to]) => !furniture.some(([start, end]) => from >= start && to <= end))
      .map((range) => ({ page, range }))
  }

  private async read(first: number, last: number): Promise<void> {
    const missing: number[] = []
    for (let page = first; page <= last; page++) if (!this.pages.has(page)) missing.push(page)
    if (missing.length === 0) return
    const lines = await loadLinesBetween(
      this.doc,
      Math.max(1, first - NEIGHBOURS),
      Math.min(this.pageCount, last + NEIGHBOURS),
      loadTextLines,
    )
    const read = missing.map((number): StoredPage => {
      const page = lines.get(number)!
      const neighbours = [-2, -1, 1, 2]
        .map((distance) => lines.get(number + distance))
        .filter((other) => other !== undefined)
      return {
        page: number,
        text: page.text,
        furniture: [...findFurniture(page, neighbours)].map((line) => [line.start, line.end]),
      }
    })
    read.forEach((page) => this.pages.set(page.page, page))
    // Sem espaço para guardar, a busca só fica mais lenta na próxima abertura.
    await this.store.save(read).catch(() => {})
  }
}
