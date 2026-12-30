import type { ReadingStretch } from './session'
import { dayKey } from './session'

export interface DayTotal {
  /** Meio-dia do dia, para nunca escorregar de data no horário de verão. */
  date: Date
  key: string
  seconds: number
}

/** Tempo mínimo para o dia contar na sequência. */
export const STREAK_MINIMUM = 60

const noon = (time: number, daysAgo = 0) => {
  const date = new Date(time)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysAgo, 12)
}

export function secondsByDay(sessions: readonly ReadingStretch[]): Map<string, number> {
  const days = new Map<string, number>()
  for (const { startedAt, activeSeconds } of sessions) {
    const key = dayKey(startedAt)
    days.set(key, (days.get(key) ?? 0) + activeSeconds)
  }
  return days
}

/** Os últimos `count` dias, do mais antigo até hoje, inclusive os sem leitura. */
export function lastDays(
  days: ReadonlyMap<string, number>,
  count: number,
  now: number,
): DayTotal[] {
  return Array.from({ length: count }, (_, i) => {
    const date = noon(now, count - 1 - i)
    const key = dayKey(date.getTime())
    return { date, key, seconds: days.get(key) ?? 0 }
  })
}

export interface Streak {
  current: number
  best: number
}

/** Dias seguidos com leitura. Hoje ainda sem leitura não quebra a sequência. */
export function streakOf(days: ReadonlyMap<string, number>, now: number): Streak {
  const read = (daysAgo: number) =>
    (days.get(dayKey(noon(now, daysAgo).getTime())) ?? 0) >= STREAK_MINIMUM
  let current = 0
  for (let ago = read(0) ? 0 : 1; read(ago); ago++) current++

  let best = 0
  for (const [key, seconds] of days) {
    if (seconds < STREAK_MINIMUM) continue
    const [year, month, day] = key.split('-').map(Number) as [number, number, number]
    const at = (offset: number) => dayKey(new Date(year, month - 1, day + offset, 12).getTime())
    const has = (offset: number) => (days.get(at(offset)) ?? 0) >= STREAK_MINIMUM
    if (has(-1)) continue
    let length = 1
    while (has(length)) length++
    best = Math.max(best, length)
  }
  return { current, best }
}
