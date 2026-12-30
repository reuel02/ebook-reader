import { useState, type PointerEvent } from 'react'
import { formatDuration } from '@/core/reader/pace'
import type { DayTotal } from '@/core/reader/stats'

const NICE_MINUTES = [10, 20, 30, 60, 120, 180, 240, 360, 480, 720, 1440]

/** Topo da escala: um número redondo que caiba o maior dia. */
const scaleOf = (days: DayTotal[]) => {
  const longest = Math.max(...days.map((d) => d.seconds)) / 60
  return (NICE_MINUTES.find((m) => m >= longest) ?? 1440) * 60
}

const longDate = (date: Date) =>
  date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

const describe = ({ date, seconds }: DayTotal) =>
  `${longDate(date)}: ${seconds > 0 ? formatDuration(seconds) : 'sem leitura'}`

/**
 * Tempo de leitura por dia. O dia escolhido, com o dedo, o mouse ou as setas,
 * aparece por extenso acima das colunas.
 */
export function DayChart({ days }: { days: DayTotal[] }) {
  const [selected, setSelected] = useState(days.length - 1)
  const top = scaleOf(days)
  const day = days[selected]!
  // Em 30 dias não cabem todos os nomes: um por semana, contando de hoje.
  const step = days.length > 7 ? 7 : 1

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - left) / width) * days.length)
    setSelected(Math.min(days.length - 1, Math.max(0, i)))
  }

  return (
    <div>
      <p aria-hidden className="mb-2">
        <strong className="text-lg font-semibold">
          {day.seconds > 0 ? formatDuration(day.seconds) : 'Sem leitura'}
        </strong>
        <span className="ml-2 text-sm text-muted">{longDate(day.date)}</span>
      </p>
      <div className="flex gap-2">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Tempo de leitura por dia"
          aria-valuemin={1}
          aria-valuemax={days.length}
          aria-valuenow={selected + 1}
          aria-valuetext={describe(day)}
          className="relative h-40 flex-1 cursor-pointer touch-pan-y"
          onPointerDown={pick}
          onPointerMove={pick}
          onKeyDown={(e) => {
            const to = {
              ArrowLeft: selected - 1,
              ArrowRight: selected + 1,
              Home: 0,
              End: days.length - 1,
            }[e.key]
            if (to === undefined) return
            e.preventDefault()
            setSelected(Math.min(days.length - 1, Math.max(0, to)))
          }}
        >
          {[0, 50, 100].map((at) => (
            <div
              key={at}
              className="absolute inset-x-0 border-t border-line"
              style={{ bottom: `${at}%` }}
            />
          ))}
          <div className="absolute inset-0 flex">
            {days.map(({ key, seconds }, i) => (
              <div
                key={key}
                className={`flex flex-1 items-end justify-center px-px ${i === selected ? 'bg-line/50' : ''}`}
              >
                <div
                  className="w-full max-w-6 rounded-t-sm bg-accent"
                  // Um dia com pouca leitura ainda se distingue de um dia sem nenhuma.
                  style={{ height: seconds > 0 ? `max(3px, ${(seconds / top) * 100}%)` : 0 }}
                />
              </div>
            ))}
          </div>
        </div>
        <div aria-hidden className="relative w-14 text-xs text-muted">
          <span className="absolute top-0 -translate-y-1/2">{formatDuration(top)}</span>
          <span className="absolute top-1/2 -translate-y-1/2">{formatDuration(top / 2)}</span>
        </div>
      </div>
      <div aria-hidden className="mt-1 mr-16 flex text-xs text-muted">
        {days.map(({ key, date }, i) => (
          <span key={key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">
            {(days.length - 1 - i) % step === 0 &&
              (step === 1
                ? date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
                : date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' }))}
          </span>
        ))}
      </div>
    </div>
  )
}
