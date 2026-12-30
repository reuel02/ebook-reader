import { linkAccount } from '@/data/sync'
import { getClient, isNetworkError } from './client'
import { setCloudState } from './state'
import { syncNow } from './sync'

export type SignInResult = { kind: 'ok' | 'other-account' } | { kind: 'error'; message: string }

const OFFLINE = 'Sem conexão com a nuvem. Verifique a internet e tente de novo.'

/**
 * Entra na conta. Se os dados deste aparelho são de outra, devolve
 * `other-account` sem ligar nada; chame de novo com `merge` para juntar.
 */
export async function signIn(email: string, password: string, merge = false): Promise<SignInResult> {
  try {
    const client = await getClient()
    const { data, error } = await client.auth.signInWithPassword({ email, password })
    if (error) {
      if (isNetworkError(error)) return { kind: 'error', message: OFFLINE }
      return { kind: 'error', message: signInMessage(error.code, error.status) }
    }
    if ((await linkAccount(data.user.id, merge)) === 'other-account') {
      await client.auth.signOut({ scope: 'local' })
      return { kind: 'other-account' }
    }
    setCloudState({
      account: { id: data.user.id, email: data.user.email ?? email },
      phase: 'syncing',
      problem: null,
    })
    void syncNow()
    return { kind: 'ok' }
  } catch (error) {
    console.error('Falha ao entrar', error)
    return {
      kind: 'error',
      message: isNetworkError(error) ? OFFLINE : 'Não foi possível entrar. Tente de novo.',
    }
  }
}

function signInMessage(code: string | undefined, status: number | undefined): string {
  if (code === 'invalid_credentials') return 'E-mail ou senha incorretos.'
  if (code === 'email_not_confirmed') return 'Esta conta ainda não foi confirmada no Supabase.'
  if (status === 429) return 'Muitas tentativas seguidas. Espere alguns minutos.'
  return 'Não foi possível entrar. Tente de novo.'
}

/** Sai só neste aparelho. Os livros e anotações continuam nele. */
export async function signOut(): Promise<void> {
  setCloudState({ account: null, phase: 'idle', problem: null, lastSync: null })
  const client = await getClient()
  await client.auth.signOut({ scope: 'local' }).catch(() => {})
}

/** Devolve a mensagem de erro, ou null se a senha foi trocada. */
export async function changePassword(password: string): Promise<string | null> {
  try {
    const client = await getClient()
    const { error } = await client.auth.updateUser({ password })
    if (!error) return null
    if (isNetworkError(error)) return OFFLINE
    if (error.code === 'same_password') return 'A senha nova é igual à atual.'
    if (error.code === 'weak_password') return 'Escolha uma senha mais longa.'
    if (error.name === 'AuthSessionMissingError') return 'Saia da conta, entre de novo e repita.'
    return 'Não foi possível trocar a senha. Tente de novo.'
  } catch {
    return OFFLINE
  }
}
