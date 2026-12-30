import { useSyncExternalStore } from 'react'

export interface Account {
  id: string
  email: string
}

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'login' | 'error'

export interface Transfer {
  bookId: string
  kind: 'upload' | 'download'
  /** De 0 a 1. */
  fraction: number
}

export interface CloudState {
  account: Account | null
  phase: SyncPhase
  /** Última vez em que tudo ficou em dia. */
  lastSync: number | null
  /** O que impede algo de ir para a nuvem, em palavras. */
  problem: string | null
  transfers: Transfer[]
}

const ACCOUNT_KEY = 'account'
const LAST_SYNC_KEY = 'lastSync'

function readStored(): Pick<CloudState, 'account' | 'lastSync'> {
  try {
    return {
      account: JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null,
      lastSync: Number(localStorage.getItem(LAST_SYNC_KEY)) || null,
    }
  } catch {
    return { account: null, lastSync: null }
  }
}

let state: CloudState = { ...readStored(), phase: 'idle', problem: null, transfers: [] }
const listeners = new Set<() => void>()

export const getCloudState = () => state

export function setCloudState(changes: Partial<CloudState>): void {
  state = { ...state, ...changes }
  try {
    if ('account' in changes) {
      if (changes.account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(changes.account))
      else localStorage.removeItem(ACCOUNT_KEY)
    }
    if ('lastSync' in changes) localStorage.setItem(LAST_SYNC_KEY, String(changes.lastSync ?? ''))
  } catch {
    // Sem localStorage, o estado vale até fechar o app.
  }
  listeners.forEach((notify) => notify())
}

export function setTransfer(transfer: Transfer): void {
  const isSame = (t: Transfer) => t.bookId === transfer.bookId && t.kind === transfer.kind
  const others = state.transfers.filter((t) => !isSame(t))
  setCloudState({ transfers: [...others, transfer] })
}

export const endTransfer = (bookId: string, kind: Transfer['kind']) =>
  setCloudState({
    transfers: state.transfers.filter((t) => t.bookId !== bookId || t.kind !== kind),
  })

export function useCloudState(): CloudState {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    () => state,
  )
}
