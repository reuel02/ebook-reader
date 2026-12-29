interface Job {
  priority: number
  run: () => Promise<void>
  signal: AbortSignal
}

/**
 * Desenha uma página por vez, a de menor prioridade numérica primeiro. Assim a
 * página que está na tela nunca espera pelas vizinhas.
 */
export class RenderQueue {
  private jobs: Job[] = []
  private busy = false

  add<T>(priority: number, signal: AbortSignal, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const onAbort = () => {
        this.jobs = this.jobs.filter((j) => j !== job)
        reject(new DOMException('Cancelado', 'AbortError'))
      }
      const job: Job = {
        priority,
        signal,
        run: () => {
          signal.removeEventListener('abort', onAbort)
          return task().then(resolve, reject)
        },
      }
      if (signal.aborted) return onAbort()
      signal.addEventListener('abort', onAbort, { once: true })
      this.jobs.push(job)
      void this.next()
    })
  }

  private async next(): Promise<void> {
    if (this.busy) return
    this.busy = true
    while (this.jobs.length > 0) {
      this.jobs.sort((a, b) => a.priority - b.priority)
      await this.jobs.shift()!.run()
    }
    this.busy = false
  }
}
