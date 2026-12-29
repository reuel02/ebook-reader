import { Minus, Plus } from 'lucide-react'
import { ThemePicker } from '@/features/settings/ThemePicker'
import { setPrefs, usePrefs, type Prefs } from '@/features/settings/prefs'
import { iconButton, secondaryButton } from '@/ui/buttons'
import { Segmented } from '@/ui/Segmented'
import { Switch } from '@/ui/Switch'
import { clampZoom, MAX_ZOOM, MIN_ZOOM } from './useGestures'
import { canFullscreen, useFullscreen } from './useFullscreen'
import { canKeepAwake } from './useWakeLock'

interface AppearancePanelProps {
  zoom: number
  onZoom: (zoom: number) => void
  onFlow: (flow: Prefs['flow']) => void
  isMeasuringMargins: boolean
  hasText: boolean
}

const shortcuts = [
  ['← →', 'Virar a página'],
  ['Espaço', 'Avançar'],
  ['+ − 0', 'Zoom'],
  ['S', 'Sumário'],
  ['G', 'Ir para a página'],
  ['N', 'Notas e destaques'],
  ['B', 'Marcar a página'],
  ['A', 'Aparência'],
  ['M', 'Mostrar controles'],
  ['F', 'Tela cheia'],
] as const

export function AppearancePanel({
  zoom,
  onZoom,
  onFlow,
  isMeasuringMargins,
  hasText,
}: AppearancePanelProps) {
  const prefs = usePrefs()
  const [isFullscreen, toggleFullscreen] = useFullscreen()

  return (
    <div className="flex flex-col gap-5 p-4">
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
      <Segmented
        label="Ajuste"
        value={prefs.fit}
        options={[
          { value: 'width', label: 'Largura' },
          { value: 'page', label: 'Página inteira' },
        ]}
        onChange={(fit) => setPrefs({ fit })}
      />
      <div className="flex items-center justify-between">
        <span>Zoom</span>
        <div className="flex items-center">
          <button
            type="button"
            className={iconButton}
            aria-label="Diminuir zoom"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => onZoom(clampZoom(zoom - 0.25))}
          >
            <Minus aria-hidden className="size-5" />
          </button>
          <output className="w-14 text-center tabular-nums">{Math.round(zoom * 100)}%</output>
          <button
            type="button"
            className={iconButton}
            aria-label="Aumentar zoom"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => onZoom(clampZoom(zoom + 0.25))}
          >
            <Plus aria-hidden className="size-5" />
          </button>
        </div>
      </div>
      <Switch
        label="Cortar margens"
        hint={isMeasuringMargins ? 'Medindo as páginas…' : undefined}
        checked={prefs.cropMargins}
        onChange={(cropMargins) => setPrefs({ cropMargins })}
      />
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
      {!hasText && (
        <p className="text-sm text-pretty text-muted">
          Este PDF é digitalizado: as páginas são imagens, sem texto para selecionar.
        </p>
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
