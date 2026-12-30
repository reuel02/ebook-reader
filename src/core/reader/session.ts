/**
 * Conta o tempo de leitura. Só vale o tempo com o livro na tela e com sinais de
 * que há alguém lendo: depois de um tempo sem tocar em nada, a contagem para.
 */

/** Tempo máximo contado entre dois sinais. Dá para ler uma página densa com folga. */
export const IDLE_AFTER = 3 * 60_000
/** Uma pausa maior que esta começa outra sessão. */
const NEW_SESSION_AFTER = 30 * 60_000
/** Menos que isto numa página é folhear, não ler. */
const MIN_PAGE_TIME = 4000

export interface ReadingStretch {
  startedAt: number
  activeSeconds: number
  pagesRead: number
}

export class ReadingClock {
  private startedAt = 0
  private activeMs = 0
  private pages = 0
  /** Tempo já contado desde que a página atual apareceu. */
  private pageMs = 0
  /** Último sinal de leitura; null com o app fora da tela. */
  private last: number | null = null
  private lastSeen = 0

  /**
   * Sinal de que há alguém lendo. Devolve true se começou uma sessão nova: o que
   * foi lido até aqui precisa ter sido gravado antes.
   */
  signal(now: number): boolean {
    const isNew = this.startedAt === 0 || this.isOver(now)
    if (isNew) {
      this.startedAt = now
      this.activeMs = 0
      this.pages = 0
      this.pageMs = 0
    } else this.count(now)
    this.last = now
    this.lastSeen = now
    return isNew
  }

  /** O app saiu da tela. */
  pause(now: number): void {
    this.count(now)
    this.last = null
  }

  /** A pessoa foi da página `from` para a `to`. */
  move(from: number, to: number): void {
    const advanced = to - from
    // No modo texto, uma tela pode juntar o fim de uma página curta e a seguinte.
    if (advanced >= 1 && advanced <= 2 && this.pageMs >= MIN_PAGE_TIME) this.pages += advanced
    this.pageMs = 0
  }

  read(now: number): ReadingStretch {
    this.count(now)
    return {
      startedAt: this.startedAt,
      activeSeconds: Math.round(this.activeMs / 1000),
      pagesRead: this.pages,
    }
  }

  /** Uma sessão não atravessa a meia-noite, para o tempo ficar no dia certo. */
  isOver(now: number): boolean {
    return now - this.lastSeen > NEW_SESSION_AFTER || dayKey(now) !== dayKey(this.startedAt)
  }

  private count(now: number): void {
    if (this.last === null) return
    // O que passar do limite já não conta; o próximo sinal recomeça a contagem.
    const until = Math.min(now, this.lastSeen + IDLE_AFTER)
    if (until <= this.last) return
    this.activeMs += until - this.last
    this.pageMs += until - this.last
    this.last = until
  }
}

/** Dia no fuso do aparelho, como "2026-12-30". */
export function dayKey(time: number): string {
  const date = new Date(time)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}
