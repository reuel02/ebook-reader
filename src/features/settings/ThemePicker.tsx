import { Check } from 'lucide-react'
import { currentTheme, setPrefs, usePrefs, type Theme } from './prefs'

const themes: { value: Theme; label: string; background: string; ink: string }[] = [
  { value: 'light', label: 'Claro', background: '#ffffff', ink: '#1c2321' },
  { value: 'sepia', label: 'Sépia', background: '#f5e9d0', ink: '#3a2e1f' },
  { value: 'dark', label: 'Escuro', background: '#1f1f1f', ink: '#dde2de' },
]

export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const selected = usePrefs().theme ?? currentTheme()
  return (
    <fieldset>
      <legend className={compact ? 'sr-only' : 'mb-1.5 text-sm text-muted'}>Tema</legend>
      <div className={compact ? 'flex' : 'flex gap-3'}>
        {themes.map(({ value, label, background, ink }) => (
          <label
            key={value}
            className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-accent ${compact ? 'w-11' : 'flex-1 border border-line'}`}
            style={compact ? undefined : { background, color: ink }}
          >
            <input
              type="radio"
              className="sr-only"
              name={compact ? 'theme-compact' : 'theme'}
              checked={value === selected}
              onChange={() => setPrefs({ theme: value })}
            />
            {compact ? (
              <span
                className={`flex size-7 items-center justify-center rounded-full border ${value === selected ? 'border-accent' : 'border-muted'}`}
                style={{ background, color: ink }}
              >
                {value === selected && <Check aria-hidden className="size-4" />}
                <span className="sr-only">{label}</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                {value === selected && <Check aria-hidden className="size-4" />}
                {label}
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
