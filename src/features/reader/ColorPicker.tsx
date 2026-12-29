import { Check } from 'lucide-react'
import type { HighlightColor } from '@/data/schema'

export const highlightColors: { value: HighlightColor; label: string; className: string }[] = [
  { value: 'yellow', label: 'Amarelo', className: 'bg-hl-yellow' },
  { value: 'green', label: 'Verde', className: 'bg-hl-green' },
  { value: 'blue', label: 'Azul', className: 'bg-hl-blue' },
  { value: 'pink', label: 'Rosa', className: 'bg-hl-pink' },
]

interface ColorPickerProps {
  /** Começo do nome de cada botão, como "Destacar em". */
  action: string
  selected?: HighlightColor | null
  onPick: (color: HighlightColor) => void
}

export function ColorPicker({ action, selected, onPick }: ColorPickerProps) {
  return (
    <div className="flex">
      {highlightColors.map(({ value, label, className }) => (
        <button
          key={value}
          type="button"
          aria-label={`${action} ${label.toLowerCase()}`}
          aria-pressed={selected === undefined ? undefined : selected === value}
          className="flex size-11 items-center justify-center rounded-lg"
          onClick={() => onPick(value)}
        >
          <span
            className={`flex size-8 items-center justify-center rounded-full border border-muted text-ink ${className}`}
          >
            {selected === value && <Check aria-hidden className="size-5" />}
          </span>
        </button>
      ))}
    </div>
  )
}
