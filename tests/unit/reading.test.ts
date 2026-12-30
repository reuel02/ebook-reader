import { describe, expect, it } from 'vitest'
import { formatDuration, secondsPerPage, timeLeft } from '@/core/reader/pace'
import { dayKey, IDLE_AFTER, ReadingClock } from '@/core/reader/session'
import { lastDays, secondsByDay, streakOf } from '@/core/reader/stats'

const at = (day: number, hour = 12, minute = 0) => new Date(2026, 2, day, hour, minute).getTime()
const SECOND = 1000
const MINUTE = 60 * SECOND

describe('relógio de leitura', () => {
  const start = at(10)

  it('soma o tempo entre os sinais', () => {
    const clock = new ReadingClock()
    expect(clock.signal(start)).toBe(true)
    expect(clock.signal(start + MINUTE)).toBe(false)
    expect(clock.read(start + 90 * SECOND)).toEqual({
      startedAt: start,
      activeSeconds: 90,
      pagesRead: 0,
    })
  })

  it('para de contar sem sinais, e volta no próximo', () => {
    const clock = new ReadingClock()
    clock.signal(start)
    expect(clock.read(start + 20 * MINUTE).activeSeconds).toBe(IDLE_AFTER / 1000)
    clock.signal(start + 20 * MINUTE)
    expect(clock.read(start + 21 * MINUTE).activeSeconds).toBe(IDLE_AFTER / 1000 + 60)
  })

  it('não conta o tempo fora da tela', () => {
    const clock = new ReadingClock()
    clock.signal(start)
    clock.pause(start + MINUTE)
    expect(clock.read(start + 2 * MINUTE).activeSeconds).toBe(60)
    clock.signal(start + 5 * MINUTE)
    expect(clock.read(start + 6 * MINUTE).activeSeconds).toBe(120)
  })

  it('ler o tempo várias vezes não o conta duas vezes', () => {
    const clock = new ReadingClock()
    clock.signal(start)
    for (let s = 10; s <= 60; s += 10) clock.read(start + s * SECOND)
    expect(clock.read(start + MINUTE).activeSeconds).toBe(60)
  })

  it('conta as páginas lidas, não as folheadas nem os saltos', () => {
    const clock = new ReadingClock()
    const turnAt = (time: number, from: number, to: number) => {
      clock.signal(time)
      clock.move(from, to)
    }
    clock.signal(start)
    turnAt(start + 30 * SECOND, 1, 2)
    turnAt(start + 31 * SECOND, 2, 3)
    turnAt(start + 32 * SECOND, 3, 2)
    turnAt(start + 60 * SECOND, 2, 40)
    turnAt(start + 90 * SECOND, 40, 41)
    expect(clock.read(start + 90 * SECOND).pagesRead).toBe(2)
  })

  it('começa outra sessão depois de uma pausa longa e na virada do dia', () => {
    const clock = new ReadingClock()
    clock.signal(start)
    expect(clock.signal(start + 29 * MINUTE)).toBe(false)
    expect(clock.signal(start + 60 * MINUTE)).toBe(true)
    expect(clock.read(start + 60 * MINUTE).activeSeconds).toBe(0)

    const late = at(10, 23, 59)
    clock.signal(late)
    expect(clock.signal(late + 2 * MINUTE)).toBe(true)
    expect(clock.read(late + 3 * MINUTE).startedAt).toBe(late + 2 * MINUTE)
  })
})

const session = (startedAt: number, activeSeconds: number, pagesRead = 0) => ({
  startedAt,
  activeSeconds,
  pagesRead,
})

describe('ritmo de leitura', () => {
  it('só estima com leitura suficiente', () => {
    expect(secondsPerPage([])).toBeNull()
    expect(secondsPerPage([session(1, 240, 4)])).toBeNull()
    expect(secondsPerPage([session(1, 240, 4), session(2, 60, 1)])).toBe(60)
  })

  it('dá preferência à leitura recente e ignora sessões sem páginas', () => {
    expect(secondsPerPage([session(1, 90_000, 100), session(2, 9000, 150), session(3, 500)])).toBe(
      60,
    )
  })

  it('escreve durações e arredonda a estimativa', () => {
    expect(formatDuration(0)).toBe('0 min')
    expect(formatDuration(20)).toBe('menos de 1 min')
    expect(formatDuration(3600)).toBe('1 h')
    expect(formatDuration(3599)).toBe('1 h')
    expect(formatDuration(12_000)).toBe('3 h 20 min')
    expect(timeLeft(1, 200, 61)).toBe('cerca de 3 h 20 min')
    expect(timeLeft(200, 200, 60)).toBe('cerca de 1 min')
    expect(timeLeft(1, 1000, 63)).toBe('cerca de 17 h 30 min')
  })
})

describe('estatísticas', () => {
  const now = at(10, 20)
  const read = (...days: number[]) => secondsByDay(days.map((day) => session(at(day), 600)))

  it('soma por dia e preenche os dias sem leitura', () => {
    const days = secondsByDay([session(at(10, 8), 60), session(at(10, 22), 30), session(at(8), 10)])
    expect(lastDays(days, 3, now).map((d) => [d.key, d.seconds])).toEqual([
      ['2026-03-08', 10],
      ['2026-03-09', 0],
      ['2026-03-10', 90],
    ])
  })

  it('conta os dias seguidos até hoje', () => {
    expect(streakOf(read(8, 9, 10), now)).toEqual({ current: 3, best: 3 })
  })

  it('hoje ainda sem leitura não quebra a sequência; ontem quebra', () => {
    expect(streakOf(read(8, 9), now).current).toBe(2)
    expect(streakOf(read(7, 8), now)).toEqual({ current: 0, best: 2 })
  })

  it('atravessa a virada do mês e do horário de verão', () => {
    const days = new Map<string, number>()
    for (let i = 0; i < 400; i++) days.set(dayKey(new Date(2018, 11, 31 - i, 12).getTime()), 600)
    expect(streakOf(days, new Date(2018, 11, 31, 1).getTime())).toEqual({ current: 400, best: 400 })
  })

  it('uma espiada de segundos não conta como dia de leitura', () => {
    expect(streakOf(secondsByDay([session(at(10), 20)]), now)).toEqual({ current: 0, best: 0 })
  })
})
