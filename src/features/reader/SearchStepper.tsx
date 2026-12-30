import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { iconButton, quietButton } from '@/ui/buttons'

interface SearchStepperProps {
  /** Posição do resultado atual, a partir de 0. */
  index: number
  count: number
  onStep: (direction: 1 | -1) => void
  onOpen: () => void
  onClose: () => void
}

/** Passa de um resultado a outro sem abrir a lista. */
export function SearchStepper({ index, count, onStep, onOpen, onClose }: SearchStepperProps) {
  return (
    <div
      role="group"
      aria-label="Resultados da busca"
      className="flex items-center rounded-lg border border-line bg-surface shadow-md"
    >
      <button
        type="button"
        className={iconButton}
        aria-label="Resultado anterior"
        disabled={index === 0}
        onClick={() => onStep(-1)}
      >
        <ChevronLeft aria-hidden />
      </button>
      <button
        type="button"
        className={`${quietButton} px-2 tabular-nums`}
        aria-label={`Resultado ${index + 1} de ${count}. Ver a lista`}
        onClick={onOpen}
      >
        {index + 1} de {count}
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label="Próximo resultado"
        disabled={index === count - 1}
        onClick={() => onStep(1)}
      >
        <ChevronRight aria-hidden />
      </button>
      <button type="button" className={iconButton} aria-label="Encerrar a busca" onClick={onClose}>
        <X aria-hidden className="size-5" />
      </button>
    </div>
  )
}
