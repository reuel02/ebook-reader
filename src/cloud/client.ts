import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Endereço e chave pública do projeto no Supabase, definidos no build (veja
 * .env.example). Sem eles o app funciona só neste aparelho, sem falar em nuvem.
 */
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isCloudConfigured = Boolean(url && key)
export const cloudUrl = url ? new URL(url).origin : ''
export const cloudKey = key ?? ''
export const BUCKET = 'books'

let client: Promise<SupabaseClient> | undefined

/** Carregado só quando preciso, para não pesar na abertura do app. */
export function getClient(): Promise<SupabaseClient> {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(cloudUrl, cloudKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    }),
  )
  client.catch(() => (client = undefined))
  return client
}

/** A sessão acabou de vez: só entrando de novo. */
export class LoginNeededError extends Error {}
/** Sem conexão, ou servidor fora do ar. Vale tentar mais tarde. */
export class OfflineError extends Error {}

/** Erros do cliente do Supabase quando a resposta nem chegou. */
export function isNetworkError(error: unknown): boolean {
  if (!navigator.onLine || error instanceof OfflineError) return true
  const { name, status, message } = (error ?? {}) as { name?: string; status?: number; message?: string }
  return (
    name === 'AuthRetryableFetchError' ||
    status === 0 ||
    (typeof status === 'number' && status >= 502 && status <= 504) ||
    /failed to fetch|load failed|network ?error|network connection|appears to be offline|module script failed|dynamically imported module/i.test(message ?? '')
  )
}

/** Duas abas abertas não podem fazer a mesma tarefa ao mesmo tempo. */
export function oneTabAtATime<T>(name: string, task: () => Promise<T>): Promise<T> {
  return 'locks' in navigator ? navigator.locks.request(name, task) : task()
}

/** Token válido da pessoa, renovado se preciso. */
export async function getAccess(): Promise<{ token: string; userId: string }> {
  if (!navigator.onLine) throw new OfflineError()
  const { auth } = await getClient()
  const { data, error } = await auth.getSession()
  if (data.session) return { token: data.session.access_token, userId: data.session.user.id }
  if (error && isNetworkError(error)) {
    // Depois de uma falha, este cliente passa um minuto sem tentar de novo. Um novo
    // tenta assim que a conexão voltar; a sessão continua guardada no aparelho.
    client = undefined
    void auth.stopAutoRefresh()
    throw new OfflineError()
  }
  throw new LoginNeededError()
}
