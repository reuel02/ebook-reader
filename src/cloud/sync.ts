import { liveQuery } from 'dexie'
import { db } from '@/data/db'
import {
  applyRemote,
  confirmSent,
  forgetRemote,
  getCursor,
  pendingChanges,
  type RemoteChange,
} from '@/data/sync'
import {
  getAccess,
  getClient,
  isCloudConfigured,
  isNetworkError,
  LoginNeededError,
  oneTabAtATime,
} from './client'
import { syncFiles } from './files'
import { getCloudState, setCloudState } from './state'
import { decodeRow, encodeChange } from './wire'

const PAGE = 500
const BATCH = 100
/** Pausa depois da última mudança, para juntar várias viradas de página num envio. */
const AFTER_CHANGE = 2500
const INTERVAL = 60_000

let running: Promise<void> | undefined
let runAgain = false
let timer: ReturnType<typeof setTimeout> | undefined

/** Sincroniza já. Se já estiver em andamento, faz mais uma volta no fim. */
export function syncNow(): Promise<void> {
  clearTimeout(timer)
  if (!isCloudConfigured || !getCloudState().account) return Promise.resolve()
  if (running) {
    runAgain = true
    return running
  }
  running = (async () => {
    do {
      runAgain = false
      await run()
    } while (runAgain)
  })().finally(() => {
    running = undefined
  })
  return running
}

function syncSoon() {
  clearTimeout(timer)
  // Fora da tela, o iPhone logo suspende o app: a última posição vai na hora.
  const delay = document.visibilityState === 'hidden' ? 0 : AFTER_CHANGE
  timer = setTimeout(() => void syncNow(), delay)
}

async function run(): Promise<void> {
  setCloudState({ phase: 'syncing' })
  try {
    const { userId } = await getAccess()
    const rejected = await oneTabAtATime('marginalia-sync', async () => {
      await pull()
      return push()
    })
    // A conta pode ter saído enquanto a rede respondia.
    if (getCloudState().account?.id !== userId) return
    setCloudState({
      phase: 'idle',
      lastSync: Date.now(),
      problem:
        rejected > 0
          ? `${rejected === 1 ? 'Um registro não foi aceito' : `${rejected} registros não foram aceitos`} pela nuvem. Ele${rejected === 1 ? ' continua guardado' : 's continuam guardados'} neste aparelho.`
          : null,
    })
    // Os PDFs demoram: não seguram a sincronização do resto.
    void syncFiles()
  } catch (error) {
    if (!getCloudState().account) return
    if (error instanceof LoginNeededError) setCloudState({ phase: 'login' })
    else if (isNetworkError(error)) setCloudState({ phase: 'offline' })
    else {
      console.error('Falha ao sincronizar', error)
      setCloudState({ phase: 'error' })
    }
  }
}

interface PulledRow {
  tbl: string
  rev: number
  data: unknown
}

/** Um por registro enviado, na mesma ordem. */
interface PushResult {
  tbl: string
  status: 'saved' | 'conflict' | 'rejected'
  rev: number | null
  /** Versão atual no servidor, em caso de conflito. */
  current: unknown
}

async function pull(): Promise<void> {
  for (;;) {
    const since = await getCursor()
    const rows = await call<PulledRow[]>('pull_changes', { since, max_rows: PAGE })
    if (rows.length === 0) return
    const changes = rows.map((r) => decodeRow(r.tbl, r.data)).filter((c) => c !== null)
    await applyRemote(changes, rows.at(-1)!.rev)
    if (rows.length < PAGE) return
  }
}

/** Devolve quantos registros o servidor recusou. */
async function push(): Promise<number> {
  const rejected = new Set<string>()
  // Cada volta resolve os conflitos da anterior; o limite evita um laço sem fim.
  for (let round = 0; round < 1000; round++) {
    const changes = await pendingChanges(BATCH, rejected)
    if (changes.length === 0) break
    const results = await call<PushResult[]>('push_changes', {
      changes: changes.map(encodeChange),
    })
    const conflicts: RemoteChange[] = []
    for (const [i, change] of changes.entries()) {
      const result = results[i]!
      if (result.status === 'saved') await confirmSent(change, result.rev!)
      else if (result.status === 'conflict' && result.current === null) await forgetRemote(change)
      else {
        const current = result.status === 'conflict' && decodeRow(result.tbl, result.current)
        if (current) conflicts.push(current)
        else rejected.add(`${change.table}/${change.row.id}`)
      }
    }
    if (conflicts.length > 0) await applyRemote(conflicts)
  }
  return rejected.size
}

/** Chama uma função do banco (supabase/migrations). */
async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const client = await getClient()
  const { data, error, status } = (await client.rpc(name, args)) as {
    data: T
    error: { message: string } | null
    status: number
  }
  if (!error) return data
  if (status === 401) throw new LoginNeededError()
  throw Object.assign(new Error(error.message), { status })
}

let started = false

/** Liga a sincronização automática. Chame uma vez, ao abrir o app. */
export function startSync(): void {
  if (started || !isCloudConfigured) return
  started = true

  // Toda gravação local passa por `dirty`, então basta observá-la.
  liveQuery(() => db.dirty.toArray()).subscribe({
    next: (pending) => {
      if (pending.length > 0) syncSoon()
    },
    error: () => {},
  })
  // Ao sair, envia o que falta; ao voltar, busca o que mudou em outro aparelho.
  document.addEventListener('visibilitychange', () => void syncNow())
  window.addEventListener('online', () => void syncNow())
  window.addEventListener('offline', () => {
    if (getCloudState().account) setCloudState({ phase: 'offline' })
  })
  setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) void syncNow()
  }, INTERVAL)
  void syncNow()
}
