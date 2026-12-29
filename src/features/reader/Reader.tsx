import { ALargeSmall, ArrowLeft, ChevronLeft, ChevronRight, Hash, List, Undo2, X } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router'
import { currentEntry, readOutline, type OutlineEntry } from '@/core/pdf/outline'
import { statusAfterMove } from '@/core/reader/progress'
import { setStatus } from '@/data/books'
import type { Book, BookLayout } from '@/data/schema'
import { setPrefs, usePrefs, type Prefs } from '@/features/settings/prefs'
import { iconButton, quietButton } from '@/ui/buttons'
import { Sheet } from '@/ui/Sheet'
import { useMediaQuery } from '@/ui/useMediaQuery'
import { AppearancePanel } from './AppearancePanel'
import { GoToPage } from './GoToPage'
import { OutlinePanel } from './OutlinePanel'
import { PagedView } from './PagedView'
import { PageSlider } from './PageSlider'
import { ScrollView } from './ScrollView'
import { SelectionBar } from './SelectionBar'
import { useCrop } from './useCrop'
import { useElementSize } from './useElementSize'
import { useFullscreen } from './useFullscreen'
import { clampZoom, type TapZone } from './useGestures'
import { usePositionSaver } from './usePositionSaver'
import { useWakeLock } from './useWakeLock'
import type { NavTarget, ReadingPoint, ViewHandle } from './viewTypes'

interface ReaderProps {
  book: Book
  doc: PDFDocumentProxy
  layout: BookLayout
  start: ReadingPoint
}

type Panel = 'outline' | 'appearance' | 'goto'

const panelTitles = { outline: 'Sumário', appearance: 'Aparência' } as const

const barButton = `${quietButton} px-1`

/** Viradas de página até o "voltar" sumir sozinho: a pessoa já ficou no destino. */
const TURNS_TO_FORGET = 5

export function Reader({ book, doc, layout, start }: ReaderProps) {
  const navigate = useNavigate()
  const prefs = usePrefs()
  const isWide = useMediaQuery('(min-width: 1024px)')
  const pageCount = layout.pageSizes.length

  const [target, setTarget] = useState<NavTarget>(() => ({
    page: Math.min(Math.max(1, start.page), pageCount),
    y: start.y,
    id: 0,
  }))
  const [page, setPage] = useState(target.page)
  const [zoom, setZoom] = useState(1)
  const [showControls, setShowControls] = useState(!prefs.seenReaderHint)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [origin, setOrigin] = useState<{ point: ReadingPoint; turns: number } | null>(null)
  const [outline, setOutline] = useState<OutlineEntry[] | null>(null)

  const point = useRef<ReadingPoint>(target)
  const status = useRef(book.status)
  const view = useRef<ViewHandle>(null)
  const stage = useRef<HTMLDivElement>(null)
  const area = useElementSize(stage)

  const save = usePositionSaver(book.id, doc, layout.hasText)
  const crop = useCrop(book.id, doc, layout.margins, prefs.cropMargins)
  const [, toggleFullscreen] = useFullscreen()
  useWakeLock(prefs.keepAwake)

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
      if (Math.abs(next.page - from) === 1) {
        setOrigin((old) =>
          old && old.turns + 1 < TURNS_TO_FORGET ? { ...old, turns: old.turns + 1 } : null,
        )
      }
    },
    [save, updateStatus],
  )

  const goTo = useCallback((next: ReadingPoint) => {
    point.current = next
    setPage(next.page)
    setTarget((old) => ({ ...next, id: old.id + 1 }))
    save(next)
  }, [save])

  const turn = useCallback(
    (direction: 1 | -1) => {
      const from = point.current.page
      const to = from + direction
      if (to < 1 || to > pageCount) return
      goTo({ page: to, y: 0 })
      updateStatus(from, to)
      setOrigin((old) =>
        old && old.turns + 1 < TURNS_TO_FORGET ? { ...old, turns: old.turns + 1 } : null,
      )
    },
    [goTo, pageCount, updateStatus],
  )

  const jump = useCallback(
    (to: number) => {
      if (to === point.current.page) return
      const from = point.current
      // Ao procurar com vários saltos, "voltar" leva ao ponto antes do primeiro.
      setOrigin((old) => ({ point: old?.point ?? from, turns: 0 }))
      goTo({ page: to, y: 0 })
    },
    [goTo],
  )

  const next = (direction: 1 | -1) => {
    if (prefs.flow === 'scroll') view.current?.advance(direction)
    else turn(direction)
  }

  const toggleControls = () => {
    setShowControls((shown) => !shown)
    if (!prefs.seenReaderHint) setPrefs({ seenReaderHint: true })
  }

  const onTap = (zone: TapZone) => {
    if (showControls || zone === 'center') toggleControls()
    else next(zone === 'left' ? -1 : 1)
  }

  const togglePanel = (name: Panel) => setPanel((open) => (open === name ? null : name))

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const element = e.target as HTMLElement
    if (document.querySelector('dialog[open]')) return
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
      '+': () => setZoom((z) => clampZoom(z + 0.25)),
      '=': () => setZoom((z) => clampZoom(z + 0.25)),
      '-': () => setZoom((z) => clampZoom(z - 0.25)),
      '0': () => setZoom(1),
      s: () => togglePanel('outline'),
      g: () => togglePanel('goto'),
      a: () => togglePanel('appearance'),
      m: toggleControls,
      f: toggleFullscreen,
      Escape: () => (panel ? setPanel(null) : setShowControls(false)),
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
  const View = prefs.flow === 'scroll' ? ScrollView : PagedView

  const changeFlow = (flow: Prefs['flow']) => {
    setPrefs({ flow })
    // A outra visualização começa no ponto em que esta parou.
    setTarget((old) => ({ ...point.current, id: old.id + 1 }))
  }

  let panelContent: ReactNode = null
  if (panel === 'outline') {
    panelContent = (
      <OutlinePanel
        entries={outline}
        page={page}
        onSelect={(to) => {
          jump(to)
          if (!isWide) {
            setPanel(null)
            setShowControls(false)
          }
        }}
      />
    )
  } else if (panel === 'appearance') {
    panelContent = (
      <AppearancePanel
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
          {area && area.width > 0 && (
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
            />
          )}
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
              disabled={page === 1}
              onClick={() => turn(-1)}
            >
              <ChevronLeft aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Próxima página"
              className={`${iconButton} absolute top-1/2 right-3 -translate-y-1/2 bg-bg/70`}
              disabled={page === pageCount}
              onClick={() => turn(1)}
            >
              <ChevronRight aria-hidden />
            </button>
          </div>
        )}

        {origin && (
          <div
            className={`absolute inset-x-0 z-10 flex justify-center transition-[bottom] ${showControls ? 'bottom-[calc(10rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(2.25rem+env(safe-area-inset-bottom))]'}`}
          >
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
          <h1 className="min-w-0 flex-1 truncate pr-3 font-serif">{book.title}</h1>
        </header>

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
          <PageSlider page={page} pageCount={pageCount} chapterOf={chapterOf} onJump={jump} />
          <div className="mx-auto grid max-w-lg grid-cols-3 px-2 pb-2">
            <button type="button" className={barButton} onClick={() => togglePanel('outline')}>
              <List aria-hidden className="size-5 shrink-0" />
              Sumário
            </button>
            <button type="button" className={barButton} onClick={() => togglePanel('goto')}>
              <Hash aria-hidden className="size-5 shrink-0" />
              Página
            </button>
            <button type="button" className={barButton} onClick={() => togglePanel('appearance')}>
              <ALargeSmall aria-hidden className="size-6 shrink-0" />
              Aparência
            </button>
          </div>
        </nav>

        <SelectionBar />
      </main>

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
        <Sheet title={panelTitles[panel]} onClose={() => setPanel(null)}>
          {panelContent}
        </Sheet>
      )}
    </div>
  )
}
