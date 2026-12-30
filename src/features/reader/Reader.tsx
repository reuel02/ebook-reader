import { useLiveQuery } from 'dexie-react-hooks'
import {
  ALargeSmall,
  ArrowLeft,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Hash,
  List,
  NotebookPen,
  Search,
  TextInitial,
  Undo2,
  X,
} from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router'
import { compareAnnotations, groupByPage } from '@/core/annotations/list'
import { annotationsToMarkdown } from '@/core/annotations/markdown'
import { chapterPages, currentEntry, readOutline, type OutlineEntry } from '@/core/pdf/outline'
import { loadPageContent, yOfOffset } from '@/core/pdf/pageContent'
import type { Match } from '@/core/pdf/bookText'
import { loadLinesBetween } from '@/core/pdf/pageLines'
import { statusAfterMove } from '@/core/reader/progress'
import { readableRange } from '@/core/reflow/sections'
import { buildAnchor } from '@/core/text/anchor'
import {
  createHighlight,
  createLooseNote,
  listAnnotations,
  removeAnnotation,
  restoreAnnotation,
  toggleBookmark,
} from '@/data/annotations'
import { setStatus } from '@/data/books'
import { findNewerElsewhere } from '@/data/positions'
import type { Annotation, Book, BookLayout, HighlightColor, ReaderMode } from '@/data/schema'
import { clampTextSize, setPrefs, usePrefs, type Prefs } from '@/features/settings/prefs'
import { iconButton, quietButton } from '@/ui/buttons'
import { safeFileName, saveFile } from '@/ui/saveFile'
import { Sheet } from '@/ui/Sheet'
import { useMediaQuery } from '@/ui/useMediaQuery'
import { AnnotationSheet } from './AnnotationSheet'
import { AppearancePanel, SCANNED_NOTICE } from './AppearancePanel'
import { FoundContext } from './foundContext'
import { GoToPage } from './GoToPage'
import { highlightAt, pagePointAt } from './highlights'
import { NotesPanel } from './NotesPanel'
import { OutlinePanel } from './OutlinePanel'
import { PagedView } from './PagedView'
import { PageSlider } from './PageSlider'
import { pointOf } from './pointOf'
import { ScrollView } from './ScrollView'
import { SearchPanel } from './SearchPanel'
import { SearchStepper } from './SearchStepper'
import { SelectionBar } from './SelectionBar'
import { rangeToPoints } from './textSelection'
import { Preparing, TextView } from './TextView'
import { useBookSearch } from './useBookSearch'
import { useCrop } from './useCrop'
import { useElementSize } from './useElementSize'
import { useFullscreen } from './useFullscreen'
import { clampZoom, type TapPoint, type TapZone } from './useGestures'
import { usePositionSaver } from './usePositionSaver'
import { usePace, useReadingTime } from './useReadingTime'
import { useWakeLock } from './useWakeLock'
import type { NavTarget, ReadingPoint, ViewHandle } from './viewTypes'

interface ReaderProps {
  book: Book
  doc: PDFDocumentProxy
  layout: BookLayout
  start: ReadingPoint
  startMode: ReaderMode
  /** Quando foi gravada a posição em que o livro abriu; 0 se nunca foi lido. */
  startedAt: number
}

type Panel = 'outline' | 'search' | 'notes' | 'appearance' | 'goto'

const panelTitles = {
  outline: 'Sumário',
  search: 'Buscar no livro',
  notes: 'Notas e destaques',
  appearance: 'Aparência',
} as const

const NO_ANNOTATIONS: Annotation[] = []
const UNDO_TIME = 6000
const TOP_OF_PAGE = { x: 0.92, y: 0.05 }

const barButton = `${quietButton} flex-col gap-0.5 px-1 py-1.5 text-sm`

/** Viradas de página até o "voltar" sumir sozinho: a pessoa já ficou no destino. */
const TURNS_TO_FORGET = 5

export function Reader({ book, doc, layout, start, startMode, startedAt }: ReaderProps) {
  const navigate = useNavigate()
  const prefs = usePrefs()
  const isWide = useMediaQuery('(min-width: 1024px)')
  const pageCount = layout.pageSizes.length

  const [target, setTarget] = useState<NavTarget>(() => ({
    page: Math.min(Math.max(1, start.page), pageCount),
    y: start.y,
    offset: start.offset,
    id: 0,
  }))
  const [page, setPage] = useState(target.page)
  const [mode, setMode] = useState<ReaderMode>(layout.hasText ? startMode : 'page')
  const [zoom, setZoom] = useState(1)
  const [showControls, setShowControls] = useState(!prefs.seenReaderHint)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [origin, setOrigin] = useState<{ point: ReadingPoint; turns: number } | null>(null)
  const [outline, setOutline] = useState<OutlineEntry[] | null>(null)

  const [editing, setEditing] = useState<{ annotation: Annotation; focusNote: boolean } | null>(
    null,
  )
  const [isPlacingNote, setIsPlacingNote] = useState(false)
  const [undo, setUndo] = useState<Annotation | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [seenAt, setSeenAt] = useState(startedAt)
  const elsewhere = useLiveQuery(() => findNewerElsewhere(book.id, seenAt), [book.id, seenAt])
  const isElsewhere = elsewhere !== undefined && elsewhere.page !== page

  const annotations = useLiveQuery(() => listAnnotations(book.id), [book.id]) ?? NO_ANNOTATIONS
  const annotationsByPage = useMemo(() => groupByPage(annotations), [annotations])
  const isBookmarked = annotationsByPage.get(page)?.some((a) => a.type === 'bookmark') ?? false

  const search = useBookSearch(book.id, doc, pageCount)
  const [chosenMatch, setChosenMatch] = useState<Match | null>(null)
  // Outra busca traz outros resultados: o escolhido deixa de valer sozinho.
  const matchIndex = chosenMatch ? search.matches.indexOf(chosenMatch) : -1
  const wantedMatch = useRef<Match | null>(null)
  const currentMatch = matchIndex < 0 ? null : chosenMatch

  const point = useRef<ReadingPoint>(target)
  const status = useRef(book.status)
  const view = useRef<ViewHandle>(null)
  const stage = useRef<HTMLDivElement>(null)
  const area = useElementSize(stage)

  const save = usePositionSaver(book.id, doc, layout.hasText, mode)
  const crop = useCrop(book.id, doc, layout.margins, prefs.cropMargins)
  const [, toggleFullscreen] = useFullscreen()
  useWakeLock(prefs.keepAwake)
  const countMove = useReadingTime(book.id)
  const pace = usePace(book.id)

  useEffect(() => {
    let cancelled = false
    readOutline(doc).then(
      (entries) => !cancelled && setOutline(entries),
      () => !cancelled && setOutline([]),
    )
    return () => {
      cancelled = true
    }
  }, [doc])

  const updateStatus = useCallback(
    (from: number, to: number) => {
      const next = statusAfterMove(status.current, from, to, pageCount)
      if (next === status.current) return
      status.current = next
      void setStatus(book.id, next)
    },
    [book.id, pageCount],
  )

  // Abrir já conta como leitura: o livro vai para "Continuar lendo".
  useEffect(() => {
    save(point.current)
    updateStatus(point.current.page, point.current.page)
  }, [save, updateStatus])

  const onMove = useCallback(
    (next: ReadingPoint) => {
      const from = point.current.page
      point.current = next
      save(next)
      if (next.page === from) return
      setPage(next.page)
      updateStatus(from, next.page)
      countMove(from, next.page)
      if (Math.abs(next.page - from) === 1) {
        setOrigin((old) =>
          old && old.turns + 1 < TURNS_TO_FORGET ? { ...old, turns: old.turns + 1 } : null,
        )
      }
    },
    [save, updateStatus, countMove],
  )

  const goTo = useCallback(
    (next: ReadingPoint) => {
      point.current = next
      setPage(next.page)
      setTarget((old) => ({ ...next, id: old.id + 1 }))
      save(next)
    },
    [save],
  )

  const turn = useCallback(
    (direction: 1 | -1) => {
      const from = point.current.page
      const to = from + direction
      if (to < 1 || to > pageCount) return
      goTo({ page: to, y: 0 })
      updateStatus(from, to)
      countMove(from, to)
      setOrigin((old) =>
        old && old.turns + 1 < TURNS_TO_FORGET ? { ...old, turns: old.turns + 1 } : null,
      )
    },
    [goTo, pageCount, updateStatus, countMove],
  )

  const jump = useCallback(
    (to: number, at?: { y: number; offset?: number }) => {
      const from = point.current
      if (to === from.page) {
        if (at) goTo({ page: to, ...at })
        return
      }
      // Ao procurar com vários saltos, "voltar" leva ao ponto antes do primeiro.
      setOrigin((old) => ({ point: old?.point ?? from, turns: 0 }))
      goTo({ page: to, y: 0, ...at })
      // Um salto não é leitura: só zera o tempo da página.
      countMove(to, to)
    },
    [goTo, countMove],
  )

  const highlight = async (range: Range, color: HighlightColor, openNote: boolean) => {
    const points = rangeToPoints(range)
    if (!points) return
    const texts = new Map<number, string>()
    for (let n = points.start.page; n <= points.end.page; n++) {
      texts.set(n, (await loadPageContent(doc, n)).index.text)
    }
    const anchor = buildAnchor(points.start, points.end, texts)
    if (!anchor) return
    if (anchor.start.page !== anchor.end.page) {
      // Entre duas páginas há cabeçalho e número, que não fazem parte do trecho.
      const pages = await loadLinesBetween(
        doc,
        Math.max(1, anchor.start.page - 2),
        Math.min(pageCount, anchor.end.page + 2),
      )
      anchor.quote = readableRange(anchor.start, anchor.end, pages) || anchor.quote
    }
    const annotation = await createHighlight(book.id, anchor, color)
    setPrefs({ highlightColor: color })
    if (openNote) setEditing({ annotation, focusNote: true })
  }

  const placeNote = async (at: { page: number; point: { x: number; y: number } }) => {
    setIsPlacingNote(false)
    const annotation = await createLooseNote(book.id, at.page, at.point)
    setEditing({ annotation, focusNote: true })
  }

  const openAnnotation = useCallback(
    (id: string) => {
      const annotation = annotations.find((a) => a.id === id)
      if (annotation) setEditing({ annotation, focusNote: false })
    },
    [annotations],
  )

  const showAnnotation = async (annotation: Annotation) => {
    const { anchor, page: to } = annotation
    const y = anchor
      ? await yOfOffset(doc, to, anchor.start.offset).catch(() => 0)
      : (annotation.point?.y ?? 0)
    jump(to, { y, offset: anchor?.start.offset })
  }

  const showMatch = async (match: Match) => {
    setChosenMatch(match)
    wantedMatch.current = match
    const offset = match.range[0]
    const y = await yOfOffset(doc, match.page, offset).catch(() => 0)
    // Em toques seguidos, só o último leva à página.
    if (wantedMatch.current === match) jump(match.page, { y, offset })
  }

  const stepMatch = (direction: 1 | -1) => {
    // Sem resultado escolhido, começa pelo primeiro a partir da página atual.
    const from = search.matches.findIndex((m) => m.page >= page)
    const to = matchIndex >= 0 ? matchIndex + direction : Math.max(0, from)
    const match = search.matches[to]
    if (match) void showMatch(match)
  }

  const deleteAnnotation = (annotation: Annotation) => {
    void removeAnnotation(annotation.id)
    // Uma nota solta abandonada em branco some sem alarde.
    const isBlank = !annotation.anchor && !annotation.note.trim()
    setUndo(isBlank ? null : annotation)
  }

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), UNDO_TIME)
    return () => clearTimeout(timer)
  }, [undo])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), UNDO_TIME)
    return () => clearTimeout(timer)
  }, [notice])

  const showInMode = (to: ReaderMode, at: ReadingPoint) => {
    setMode(to)
    goTo(at)
  }

  const toggleMode = () => {
    if (!layout.hasText) return setNotice(SCANNED_NOTICE)
    showInMode(mode === 'page' ? 'text' : 'page', point.current)
  }

  const next = (direction: 1 | -1) => {
    if (mode === 'text' || prefs.flow === 'scroll') view.current?.advance(direction)
    else turn(direction)
  }

  const toggleControls = () => {
    setShowControls((shown) => !shown)
    if (!prefs.seenReaderHint) setPrefs({ seenReaderHint: true })
  }

  const onTap = (zone: TapZone, { x, y }: TapPoint) => {
    if (isPlacingNote) {
      const at = pagePointAt(stage.current!, x, y)
      if (at) void placeNote(at)
      return
    }
    const id = highlightAt(stage.current!, x, y)
    if (id) return openAnnotation(id)
    if (showControls || zone === 'center') toggleControls()
    else next(zone === 'left' ? -1 : 1)
  }

  const resize = (direction: 1 | -1) => {
    if (mode === 'text') setPrefs({ textSize: clampTextSize(prefs.textSize + direction) })
    else setZoom((z) => clampZoom(z + direction * 0.25))
  }

  const openSearch = () => {
    setPanel('search')
    // Com o painel já aberto, só devolve o foco ao campo.
    document.querySelector<HTMLElement>('[role=search] input')?.focus()
  }

  const togglePanel = (name: Panel) => setPanel((open) => (open === name ? null : name))

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const element = e.target as HTMLElement
    if (document.querySelector('dialog[open]')) return
    // A busca do navegador não enxerga as páginas que não estão na tela.
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      return openSearch()
    }
    if (element.closest('input:not([type=radio],[type=checkbox]), select, textarea')) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Setas trocam a opção e Espaço aciona o botão quando um controle tem o foco.
    if (element.closest('input') && e.key.startsWith('Arrow')) return
    if (element.closest('button, a, input') && (e.key === ' ' || e.key === 'Enter')) return

    const actions: Record<string, () => void> = {
      ArrowRight: () => next(1),
      ArrowLeft: () => next(-1),
      ArrowDown: () => view.current?.scrollBy(60),
      ArrowUp: () => view.current?.scrollBy(-60),
      PageDown: () => view.current?.advance(1),
      PageUp: () => view.current?.advance(-1),
      ' ': () => view.current?.advance(e.shiftKey ? -1 : 1),
      Home: () => jump(1),
      End: () => jump(pageCount),
      '+': () => resize(1),
      '=': () => resize(1),
      '-': () => resize(-1),
      '0': () => (mode === 'text' ? setPrefs({ textSize: 19 }) : setZoom(1)),
      t: toggleMode,
      s: () => togglePanel('outline'),
      g: () => togglePanel('goto'),
      a: () => togglePanel('appearance'),
      n: () => togglePanel('notes'),
      '/': openSearch,
      b: () => void toggleBookmark(book.id, page),
      m: toggleControls,
      f: toggleFullscreen,
      Escape: () => {
        if (isPlacingNote) setIsPlacingNote(false)
        else if (panel) setPanel(null)
        else setShowControls(false)
      },
    }
    const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key]
    if (!action) return
    e.preventDefault()
    action()
  })

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const chapterOf = (n: number) => (outline ? currentEntry(outline, n)?.title : undefined)
  const chapters = useMemo(() => outline && chapterPages(outline), [outline])
  const View = prefs.flow === 'scroll' ? ScrollView : PagedView

  const changeFlow = (flow: Prefs['flow']) => {
    setPrefs({ flow })
    // A outra visualização começa no ponto em que esta parou.
    setTarget((old) => ({ ...point.current, id: old.id + 1 }))
  }

  const closeOnPhone = () => {
    if (isWide) return
    setPanel(null)
    setShowControls(false)
  }

  let panelContent: ReactNode = null
  if (panel === 'outline') {
    panelContent = (
      <OutlinePanel
        entries={outline}
        page={page}
        onSelect={(to) => {
          jump(to)
          closeOnPhone()
        }}
      />
    )
  } else if (panel === 'search') {
    panelContent = (
      <SearchPanel
        search={search}
        hasText={layout.hasText}
        current={currentMatch}
        chapterOf={chapterOf}
        onSelect={(match) => {
          void showMatch(match)
          closeOnPhone()
        }}
        onSubmit={isWide ? () => stepMatch(1) : undefined}
        onEscape={isWide ? () => setPanel(null) : undefined}
      />
    )
  } else if (panel === 'notes') {
    panelContent = (
      <NotesPanel
        annotations={annotations}
        chapterOf={chapterOf}
        onSelect={(annotation) => {
          void showAnnotation(annotation)
          closeOnPhone()
        }}
        onEdit={(annotation) => {
          if (!isWide) setPanel(null)
          setEditing({ annotation, focusNote: false })
        }}
        onAddNote={() => {
          closeOnPhone()
          // No modo texto não há ponto da página para tocar.
          if (mode === 'text') void placeNote({ page, point: TOP_OF_PAGE })
          else setIsPlacingNote(true)
        }}
        onExport={() => {
          const markdown = annotationsToMarkdown(
            book,
            [...annotations].sort(compareAnnotations),
            chapterOf,
          )
          void saveFile(`${safeFileName(book.title)}.md`, markdown, 'text/markdown')
        }}
      />
    )
  } else if (panel === 'appearance') {
    panelContent = (
      <AppearancePanel
        mode={mode}
        onMode={(to) => showInMode(to, point.current)}
        zoom={zoom}
        onZoom={setZoom}
        onFlow={changeFlow}
        isMeasuringMargins={crop.isMeasuring}
        hasText={layout.hasText}
      />
    )
  }

  return (
    <div className="fixed inset-0 flex bg-page pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] lg:bg-bg">
      {panel && panel !== 'goto' && isWide && (
        <aside
          aria-label={panelTitles[panel]}
          className="flex w-80 shrink-0 flex-col border-r border-line bg-surface"
        >
          <header className="flex items-center justify-between border-b border-line py-1 pr-1 pl-4">
            <h2 className="font-serif text-lg font-medium">{panelTitles[panel]}</h2>
            <button
              type="button"
              className={iconButton}
              aria-label="Fechar painel"
              onClick={() => setPanel(null)}
            >
              <X aria-hidden />
            </button>
          </header>
          <div className="overflow-y-auto">{panelContent}</div>
        </aside>
      )}

      <main aria-label={book.title} className="relative min-w-0 flex-1">
        <div
          ref={stage}
          className="absolute inset-x-0 top-0 bottom-[calc(1.75rem+max(0rem,env(safe-area-inset-bottom)-0.75rem))] lg:top-3"
        >
          <FoundContext value={currentMatch}>
            {area && area.width > 0 && mode === 'text' && !chapters && <Preparing />}
            {area && area.width > 0 && mode === 'text' && chapters && (
              <TextView
                key={prefs.flow}
                ref={view}
                doc={doc}
                pageCount={pageCount}
                chapters={chapters}
                area={area}
                target={target}
                onMove={onMove}
                onTap={onTap}
                annotations={annotationsByPage}
                onShowPage={(to) => showInMode('page', { page: to, y: 0 })}
              />
            )}
            {area && area.width > 0 && mode === 'page' && (
              <View
                key={prefs.flow}
                ref={view}
                doc={doc}
                pageSizes={layout.pageSizes}
                marginsFor={crop.marginsFor}
                onMargins={crop.onMargins}
                hasText={layout.hasText}
                area={area}
                fit={prefs.fit}
                zoom={zoom}
                onZoom={setZoom}
                target={target}
                page={page}
                onMove={onMove}
                onTurn={turn}
                onTap={onTap}
                annotations={annotationsByPage}
                onOpenAnnotation={openAnnotation}
              />
            )}
          </FoundContext>
        </div>

        <p
          data-testid="page-status"
          className="pointer-events-none absolute inset-x-0 bottom-[max(0rem,env(safe-area-inset-bottom)-0.75rem)] flex h-7 items-center justify-center text-xs text-muted tabular-nums"
        >
          {page} de {pageCount}
        </p>

        {prefs.flow === 'paged' && (
          <div className="hidden pointer-fine:block">
            <button
              type="button"
              aria-label="Página anterior"
              className={`${iconButton} absolute top-1/2 left-3 -translate-y-1/2 bg-bg/70`}
              disabled={mode === 'page' && page === 1}
              onClick={() => next(-1)}
            >
              <ChevronLeft aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Próxima página"
              className={`${iconButton} absolute top-1/2 right-3 -translate-y-1/2 bg-bg/70`}
              disabled={mode === 'page' && page === pageCount}
              onClick={() => next(1)}
            >
              <ChevronRight aria-hidden />
            </button>
          </div>
        )}

        {(origin || undo || notice || isElsewhere || currentMatch) && (
          <div
            className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center gap-2 *:pointer-events-auto transition-[bottom] ${!showControls ? 'bottom-[calc(2.25rem+env(safe-area-inset-bottom))]' : pace === null ? 'bottom-[calc(10rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(11.25rem+env(safe-area-inset-bottom))]'}`}
          >
            {notice && (
              <p
                role="status"
                className="mx-6 max-w-sm rounded-lg border border-line bg-surface p-4 text-center text-pretty shadow-md"
              >
                {notice}
              </p>
            )}
            {isElsewhere && (
              <div
                role="status"
                className="mx-3 max-w-sm rounded-lg border border-line bg-surface p-2 shadow-md"
              >
                <p className="px-2 pt-1 text-pretty">
                  Em outro aparelho você parou na página {elsewhere.page}.
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    className={`${quietButton} px-3`}
                    onClick={() => setSeenAt(elsewhere.updatedAt)}
                  >
                    Ficar aqui
                  </button>
                  <button
                    type="button"
                    className={`${quietButton} px-3 text-accent!`}
                    onClick={() => {
                      const { page: to, ...at } = pointOf(elsewhere)
                      jump(to, at)
                      setSeenAt(elsewhere.updatedAt)
                    }}
                  >
                    Ir para a página {elsewhere.page}
                  </button>
                </div>
              </div>
            )}
            {undo && (
              <div
                role="status"
                className="flex items-center rounded-lg border border-line bg-surface pl-4 shadow-md"
              >
                {undo.anchor ? 'Destaque excluído' : 'Nota excluída'}
                <button
                  type="button"
                  className={`${quietButton} px-4 text-accent!`}
                  onClick={() => {
                    void restoreAnnotation(undo.id)
                    setUndo(null)
                  }}
                >
                  Desfazer
                </button>
              </div>
            )}
            {currentMatch && (
              <SearchStepper
                index={matchIndex}
                count={search.matches.length}
                onStep={stepMatch}
                onOpen={() => setPanel('search')}
                onClose={() => setChosenMatch(null)}
              />
            )}
            {origin && (
              <button
                type="button"
                className={`${quietButton} border border-line bg-surface px-4 shadow-md`}
                onClick={() => {
                  goTo(origin.point)
                  setOrigin(null)
                }}
              >
                <Undo2 aria-hidden className="size-5" />
                Voltar à página {origin.point.page}
              </button>
            )}
          </div>
        )}

        {!showControls && (
          <button
            type="button"
            className="sr-only top-2 left-2 z-20 rounded-lg bg-surface p-3 focus:not-sr-only focus:absolute"
            onClick={toggleControls}
          >
            Mostrar controles
          </button>
        )}

        <header
          inert={!showControls}
          className={`absolute inset-x-0 top-0 z-20 flex items-center gap-1 border-b border-line bg-surface p-1 transition-opacity duration-150 ${showControls ? '' : 'opacity-0'}`}
        >
          <button
            type="button"
            className={iconButton}
            aria-label="Voltar à biblioteca"
            onClick={() => void navigate('/', { replace: true })}
          >
            <ArrowLeft aria-hidden />
          </button>
          <h1 className="min-w-0 flex-1 truncate font-serif">{book.title}</h1>
          <button
            type="button"
            className={`${iconButton} mr-13`}
            aria-label={mode === 'page' ? 'Ler no modo texto' : 'Voltar ao modo página'}
            title={mode === 'page' ? 'Modo texto' : 'Modo página'}
            onClick={toggleMode}
          >
            {mode === 'page' ? <TextInitial aria-hidden /> : <BookOpen aria-hidden />}
          </button>
        </header>

        <button
          type="button"
          aria-label="Marcar esta página"
          aria-pressed={isBookmarked}
          className={`absolute top-0 right-1 z-30 flex h-13 w-12 justify-center ${showControls ? 'items-center' : 'items-start'}`}
          onClick={() => void toggleBookmark(book.id, page)}
        >
          <Bookmark
            aria-hidden
            className={`size-7 ${isBookmarked ? 'fill-accent text-accent' : 'text-muted'} ${showControls ? '' : `-mt-1 ${isBookmarked ? '' : 'opacity-40'}`}`}
          />
        </button>

        {isPlacingNote && (
          <div
            role="status"
            className="absolute inset-x-3 top-3 z-40 mx-auto flex max-w-md flex-col gap-1 rounded-xl border border-line bg-surface p-2 shadow-lg"
          >
            <p className="px-2 pt-1">Toque no ponto da página em que a nota deve ficar.</p>
            <div className="flex justify-end">
              <button
                type="button"
                className={`${quietButton} px-3`}
                onClick={() => setIsPlacingNote(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`${quietButton} px-3 text-accent!`}
                onClick={() => void placeNote({ page, point: TOP_OF_PAGE })}
              >
                Pôr no alto da página
              </button>
            </div>
          </div>
        )}

        {showControls && !prefs.seenReaderHint && (
          <p className="pointer-events-none absolute inset-x-6 top-1/3 z-10 mx-auto max-w-xs rounded-xl border border-line bg-surface p-4 text-center text-pretty shadow-lg">
            Toque no centro da tela para esconder ou mostrar os controles. Toque nas laterais ou
            deslize para virar a página.
          </p>
        )}

        <nav
          inert={!showControls}
          aria-label="Controles de leitura"
          className={`absolute inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] transition-opacity duration-150 ${showControls ? '' : 'opacity-0'}`}
        >
          <PageSlider
            page={page}
            pageCount={pageCount}
            pace={pace}
            chapterOf={chapterOf}
            onJump={jump}
          />
          <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pb-1">
            <button type="button" className={barButton} onClick={() => togglePanel('outline')}>
              <List aria-hidden className="size-5 shrink-0" />
              Sumário
            </button>
            <button type="button" className={barButton} onClick={() => togglePanel('search')}>
              <Search aria-hidden className="size-5 shrink-0" />
              Buscar
            </button>
            <button type="button" className={barButton} onClick={() => togglePanel('notes')}>
              <NotebookPen aria-hidden className="size-5 shrink-0" />
              Notas
            </button>
            <button type="button" className={barButton} onClick={() => togglePanel('goto')}>
              <Hash aria-hidden className="size-5 shrink-0" />
              Página
            </button>
            <button type="button" className={barButton} onClick={() => togglePanel('appearance')}>
              <ALargeSmall aria-hidden className="size-5 shrink-0" />
              Aparência
            </button>
          </div>
        </nav>

        <SelectionBar
          onHighlight={(range, color) => void highlight(range, color, false)}
          onNote={(range) => void highlight(range, prefs.highlightColor, true)}
        />
      </main>

      {editing && (
        <AnnotationSheet
          key={editing.annotation.id}
          annotation={editing.annotation}
          focusNote={editing.focusNote}
          onDelete={deleteAnnotation}
          onClose={() => setEditing(null)}
        />
      )}
      {panel === 'goto' && (
        <GoToPage
          pageCount={pageCount}
          onClose={() => setPanel(null)}
          onGo={(to) => {
            jump(to)
            setPanel(null)
            setShowControls(false)
          }}
        />
      )}
      {panel && panel !== 'goto' && !isWide && (
        <Sheet
          title={panelTitles[panel]}
          isTall={panel === 'search'}
          onClose={() => setPanel(null)}
        >
          {panelContent}
        </Sheet>
      )}
    </div>
  )
}
