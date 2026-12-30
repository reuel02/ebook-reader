/**
 * Modelo de dados. Todo registro sincronizável tem ID gerado no cliente,
 * datas em milissegundos e exclusão lógica. As tabelas da nuvem têm os mesmos
 * campos (supabase/migrations).
 */

export interface SyncFields {
  createdAt: number
  updatedAt: number
  deletedAt: number | null
  /** Revisão atribuída pelo servidor; null enquanto nunca foi enviado. */
  rev: number | null
}

export type BookStatus = 'unread' | 'reading' | 'finished'

export interface Book extends SyncFields {
  /** Derivado do hash do arquivo: o mesmo PDF tem o mesmo ID em qualquer aparelho. */
  id: string
  sha256: string
  fileName: string
  fileSize: number
  title: string
  author: string
  pageCount: number
  status: BookStatus
  finishedAt: number | null
}

export interface TextPoint {
  /** Página do PDF, começando em 1. */
  page: number
  /** Posição no texto canônico da página (core/text/pageText.ts). */
  offset: number
}

/** Âncora de um trecho. Não depende de zoom, tela nem modo de leitura. */
export interface TextAnchor {
  start: TextPoint
  end: TextPoint
  quote: string
  before: string
  after: string
  extractionVersion: number
}

export type AnnotationType = 'highlight' | 'note' | 'bookmark'
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink'

export interface Annotation extends SyncFields {
  id: string
  bookId: string
  type: AnnotationType
  page: number
  color: HighlightColor | null
  note: string
  /** Presente em destaques e notas presas a um trecho. */
  anchor: TextAnchor | null
  /** Notas soltas: posição relativa na página, de 0 a 1. */
  point: { x: number; y: number } | null
}

export type ReaderMode = 'page' | 'text'

/** Uma linha por livro e aparelho, para comparar o avanço entre eles. */
export interface ReadingPosition extends SyncFields {
  id: string
  bookId: string
  deviceId: string
  mode: ReaderMode
  page: number
  /** Altura relativa na página inteira, de 0 (topo) a 1. */
  y: number
  /** Posição equivalente no texto canônico; null se a página não tem texto. */
  textOffset: number | null
  extractionVersion: number
}

export interface ReadingSession extends SyncFields {
  id: string
  bookId: string
  deviceId: string
  startedAt: number
  activeSeconds: number
  pagesRead: number
}

export interface Collection extends SyncFields {
  id: string
  name: string
}

export interface BookCollection extends SyncFields {
  id: string
  bookId: string
  collectionId: string
}

// ---------- Só neste aparelho ----------

export interface BookFile {
  bookId: string
  blob: Blob
}

export interface BookCover {
  bookId: string
  blob: Blob
}

/** Margens a cortar, como fração da página (0 a 1). */
export interface Margins {
  left: number
  top: number
  right: number
  bottom: number
}

/** Dados calculados a partir do PDF; podem ser refeitos a qualquer momento. */
export interface BookLayout {
  bookId: string
  /** Largura e altura de cada página, em pontos do PDF. */
  pageSizes: [number, number][]
  hasText: boolean
  margins: Margins | null
}

export interface PageText {
  bookId: string
  page: number
  extractionVersion: number
  text: string
  /** Cabeçalho, rodapé e número da página, que a busca ignora. */
  furniture: [number, number][]
}

export type SyncedTable =
  | 'books'
  | 'annotations'
  | 'positions'
  | 'sessions'
  | 'collections'
  | 'bookCollections'

/** Registro alterado que ainda não foi enviado para a nuvem. */
export interface DirtyRecord {
  table: SyncedTable
  recordId: string
  changedAt: number
  /** Como o registro estava na última sincronização; ausente se nunca foi enviado. */
  base?: SyncFields & { id: string }
}

/** Livro com cópia guardada na nuvem, segundo a última consulta. */
export interface CloudFile {
  bookId: string
  hasPdf: boolean
  hasCover: boolean
}

export interface MetaEntry {
  key: string
  value: string
}
