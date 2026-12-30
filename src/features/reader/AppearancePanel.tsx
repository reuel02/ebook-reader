import { Minus, Plus } from 'lucide-react'
import { ThemePicker } from '@/features/settings/ThemePicker'
import type { ReaderMode } from '@/data/schema'
import {
  clampTextSize,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  setPrefs,
  usePrefs,
  type Prefs,
} from '@/features/settings/prefs'
import { iconButton, secondaryButton } from '@/ui/buttons'
import { Segmented } from '@/ui/Segmented'
import { Switch } from '@/ui/Switch'
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from './useGestures'
import { canFullscreen, useFullscreen } from './useFullscreen'
import { canKeepAwake } from './useWakeLock'

interface AppearancePanelProps {
  mode: ReaderMode
  onMode: (mode: ReaderMode) => void
  zoom: number
  onZoom: (zoom: number) => void
  onFlow: (flow: Prefs['flow']) => void
  isMeasuringMargins: boolean
  hasText: boolean
}

/** Aviso para PDFs sem texto, em que o modo texto não funciona. */
export const SCANNED_NOTICE =
  'Este PDF é digitalizado: as páginas são imagens. Por isso não há modo texto nem seleção.'

const shortcuts = [
  ['← →', 'Virar a página'],
  ['Espaço', 'Avançar'],
  ['T', 'Trocar de modo'],
  ['+ − 0', 'Zoom ou letra'],
  ['S', 'Sumário'],
  ['/', 'Buscar no livro'],
  ['G', 'Ir para a página'],
  ['N', 'Notas e destaques'],
  ['B', 'Marcar a página'],
  ['A', 'Aparência'],
  ['M', 'Mostrar controles'],
  ['F', 'Tela cheia'],
] as const

export function AppearancePanel({
  mode,
  onMode,
  zoom,
  onZoom,
  onFlow,
  isMeasuringMargins,
  hasText,
}: AppearancePanelProps) {
  const prefs = usePrefs()
  const { textSize } = prefs
  const [isFullscreen, toggleFullscreen] = useFullscreen()

  return (
    <div className="flex flex-col gap-5 p-4">
      {hasText ? (
        <Segmented
          label="Modo"
          value={mode}
          options={[
            { value: 'page', label: 'Página' },
            { value: 'text', label: 'Texto' },
          ]}
          onChange={onMode}
        />
      ) : (
        <p className="text-sm text-pretty text-muted">{SCANNED_NOTICE}</p>
      )}
      <ThemePicker />
      <Segmented
        label="Leitura"
        value={prefs.flow}
        options={[
          { value: 'paged', label: 'Páginas' },
          { value: 'scroll', label: 'Rolagem' },
        ]}
        onChange={onFlow}
      />
      {mode === 'page' ? (
        <>
          <Segmented
            label="Ajuste"
            value={prefs.fit}
            options={[
              { value: 'width', label: 'Largura' },
              { value: 'page', label: 'Página inteira' },
            ]}
            onChange={(fit) => setPrefs({ fit })}
          />
          <Stepper
            label="Zoom"
            value={`${Math.round(zoom * 100)}%`}
            less={zoom > MIN_ZOOM && (() => onZoom(clampZoom(zoom - 0.25)))}
            more={zoom < MAX_ZOOM && (() => onZoom(clampZoom(zoom + 0.25)))}
            lessLabel="Diminuir zoom"
            moreLabel="Aumentar zoom"
          />
          <Switch
            label="Cortar margens"
            hint={isMeasuringMargins ? 'Medindo as páginas…' : undefined}
            checked={prefs.cropMargins}
            onChange={(cropMargins) => setPrefs({ cropMargins })}
          />
        </>
      ) : (
        <>
          <Segmented
            label="Letra"
            value={prefs.textFont}
            options={[
              { value: 'serif', label: 'Com serifa' },
              { value: 'sans', label: 'Sem serifa' },
            ]}
            onChange={(textFont) => setPrefs({ textFont })}
          />
          <Stepper
            label="Tamanho"
            value={String(textSize)}
            less={textSize > MIN_TEXT_SIZE && (() => setPrefs({ textSize: clampTextSize(textSize - 1) }))}
            more={textSize < MAX_TEXT_SIZE && (() => setPrefs({ textSize: clampTextSize(textSize + 1) }))}
            lessLabel="Diminuir letra"
            moreLabel="Aumentar letra"
          />
          <Segmented
            label="Espaço entre linhas"
            value={prefs.textSpacing}
            options={[
              { value: 'tight', label: 'Menor' },
              { value: 'normal', label: 'Normal' },
              { value: 'loose', label: 'Maior' },
            ]}
            onChange={(textSpacing) => setPrefs({ textSpacing })}
          />
          <Segmented
            label="Margens"
            value={prefs.textMargins}
            options={[
              { value: 'narrow', label: 'Estreitas' },
              { value: 'medium', label: 'Médias' },
              { value: 'wide', label: 'Largas' },
            ]}
            onChange={(textMargins) => setPrefs({ textMargins })}
          />
        </>
      )}
      {canKeepAwake && (
        <Switch
          label="Manter a tela acesa"
          checked={prefs.keepAwake}
          onChange={(keepAwake) => setPrefs({ keepAwake })}
        />
      )}
      {canFullscreen && (
        <button type="button" className={secondaryButton} onClick={toggleFullscreen}>
          {isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
        </button>
      )}
      <section className="hidden pointer-fine:block">
        <h3 className="mb-1.5 text-sm text-muted">Atalhos do teclado</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {shortcuts.map(([keys, action]) => (
            <div key={keys} className="contents">
              <dt className="font-medium">{keys}</dt>
              <dd className="text-muted">{action}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}

interface StepperProps {
  label: string
  value: string
  /** Ação de cada botão; `false` no limite. */
  less: false | (() => void)
  more: false | (() => void)
  lessLabel: string
  moreLabel: string
}

function Stepper({ label, value, less, more, lessLabel, moreLabel }: StepperProps) {
  return (
    <div className="flex items-center justify-between">
      <span>{label}</span>
      <div className="flex items-center">
        <button
          type="button"
          className={iconButton}
          aria-label={lessLabel}
          disabled={!less}
          onClick={less || undefined}
        >
          <Minus aria-hidden className="size-5" />
        </button>
        <output className="w-14 text-center tabular-nums">{value}</output>
        <button
          type="button"
          className={iconButton}
          aria-label={moreLabel}
          disabled={!more}
          onClick={more || undefined}
        >
          <Plus aria-hidden className="size-5" />
        </button>
      </div>
    </div>
  )
}
