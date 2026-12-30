import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { formatDuration } from '@/core/reader/pace'
import { lastDays, secondsByDay, streakOf, type DayTotal } from '@/core/reader/stats'
import { db } from '@/data/db'
import { listSessions } from '@/data/sessions'
import { Segmented } from '@/ui/Segmented'
import { Sheet } from '@/ui/Sheet'
import { DayChart } from './DayChart'

const days = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`

/** Resumo da leitura na biblioteca; abre as estatísticas. */
export function ReadingStats() {
  const [visits, setVisits] = useState(0)
  const found = useLiveQuery(
    async () => ({ sessions: await listSessions(), now: Date.now() }),
    [visits],
  )
  const [isOpen, setIsOpen] = useState(false)

  // O app pode passar dias aberto na biblioteca: "hoje" se renova na volta.
  useEffect(() => {
    const onChange = () => setVisits((n) => n + 1)
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [])

  if (!found || found.sessions.length === 0) return null
  const { sessions, now } = found

  const byDay = secondsByDay(sessions)
  const today = lastDays(byDay, 1, now)[0]!.seconds
  const { current } = streakOf(byDay, now)

  return (
    <>
      <button
        type="button"
        className="mt-3 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2 text-left md:max-w-xl"
        onClick={() => setIsOpen(true)}
      >
        <span>
          {today > 0 ? `${formatDuration(today)} de leitura hoje` : 'Sua leitura'}
          {current > 1 && <span className="text-muted">, {days(current)} seguidos</span>}
        </span>
        <span className="sr-only">Ver estatísticas</span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
      </button>
      {isOpen && <StatsSheet byDay={byDay} now={now} onClose={() => setIsOpen(false)} />}
    </>
  )
}

const periods = [
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
] as const

interface StatsSheetProps {
  byDay: ReadonlyMap<string, number>
  now: number
  onClose: () => void
}

function StatsSheet({ byDay, now, onClose }: StatsSheetProps) {
  const [period, setPeriod] = useState<'7' | '30'>('7')
  const finished = useLiveQuery(async () =>
    // Inclui os já excluídos da biblioteca: foram lidos do mesmo jeito.
    (await db.books.toArray())
      .filter((book) => book.status === 'finished')
      .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0)),
  )
  const shown = lastDays(byDay, Number(period), now)
  const total = shown.reduce((sum, day) => sum + day.seconds, 0)
  const streak = streakOf(byDay, now)

  return (
    <Sheet title="Sua leitura" onClose={onClose}>
      <div className="flex flex-col gap-6 p-4">
        <dl className="grid grid-cols-2 gap-4">
          <Figure label="Dias seguidos" value={String(streak.current)}>
            Maior sequência: {days(streak.best)}
          </Figure>
          <Figure label="Livros concluídos" value={String(finished?.length ?? 0)}>
            {finishedThisYear(finished ?? [], now)} este ano
          </Figure>
        </dl>

        <section className="flex flex-col gap-4">
          <Segmented label="Tempo por dia" value={period} options={periods} onChange={setPeriod} />
          <DayChart key={period} days={shown} />
          <p className="text-sm text-muted">
            Total: {formatDuration(total)}. Média: {formatDuration(total / shown.length)} por dia.
          </p>
          <DayTable days={shown} />
        </section>

        {finished && finished.length > 0 && (
          <section>
            <h3 className="font-medium">Livros concluídos</h3>
            <ul className="mt-1">
              {finished.map(({ id, title, finishedAt }) => (
                <li
                  key={id}
                  className="flex min-h-11 items-center justify-between gap-4 border-b border-line py-2 last:border-0"
                >
                  <span className="font-serif">{title}</span>
                  {finishedAt && (
                    <span className="shrink-0 text-sm text-muted tabular-nums">
                      {new Date(finishedAt).toLocaleDateString('pt-BR')}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="text-sm text-pretty text-muted">
          O tempo só conta com o livro na tela, e para depois de 3 minutos sem nenhum toque.
        </p>
      </div>
    </Sheet>
  )
}

const finishedThisYear = (books: { finishedAt: number | null }[], now: number) =>
  books.filter(
    (b) => b.finishedAt && new Date(b.finishedAt).getFullYear() === new Date(now).getFullYear(),
  ).length

function Figure({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-3xl font-semibold">{value}</dd>
      <dd className="text-sm text-muted">{children}</dd>
    </div>
  )
}

/** Os mesmos números do gráfico, para quem prefere ler ou usa leitor de tela. */
function DayTable({ days }: { days: DayTotal[] }) {
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-accent">
        Ver em tabela
      </summary>
      <table className="w-full text-left">
        <thead className="text-sm text-muted">
          <tr>
            <th className="py-1 font-normal">Dia</th>
            <th className="py-1 text-right font-normal">Tempo de leitura</th>
          </tr>
        </thead>
        <tbody>
          {[...days].reverse().map(({ key, date, seconds }) => (
            <tr key={key} className="border-t border-line">
              <td className="py-2">
                {date.toLocaleDateString('pt-BR', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })}
              </td>
              <td className="py-2 text-right tabular-nums">
                {seconds > 0 ? formatDuration(seconds) : 'sem leitura'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
