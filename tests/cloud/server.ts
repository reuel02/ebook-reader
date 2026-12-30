import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** Contas de teste no Supabase local (scripts/cloud-e2e.mjs). */

const url = process.env.VITE_SUPABASE_URL!
const publicKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!
const options = { auth: { persistSession: false, autoRefreshToken: false } }

export const admin = () => createClient(url, process.env.SUPABASE_SECRET_KEY!, options)
export const visitor = () => createClient(url, publicKey, options)

export const PASSWORD = 'senha-de-teste-123'

export interface TestUser {
  id: string
  email: string
  client: SupabaseClient
}

/** Cada teste tem a própria conta, então todos podem rodar ao mesmo tempo. */
export async function newUser(): Promise<TestUser> {
  const email = `leitor-${crypto.randomUUID()}@exemplo.test`
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  })
  if (error) throw error
  const client = visitor()
  const signedIn = await client.auth.signInWithPassword({ email, password: PASSWORD })
  if (signedIn.error) throw signedIn.error
  return { id: data.user.id, email, client }
}

export const bookRow = (id: string, changes: object = {}) => ({
  id,
  created_at: 1,
  updated_at: 1,
  deleted_at: null,
  sha256: 'a'.repeat(64),
  file_name: 'livro.pdf',
  file_size: 10,
  title: 'Livro',
  author: '',
  page_count: 3,
  status: 'unread',
  finished_at: null,
  ...changes,
})

/** Chama uma função do banco e falha se ela falhar. */
async function call<T>(client: SupabaseClient, name: string, args: object): Promise<T> {
  const response = (await client.rpc(name, args)) as { data: T; error: Error | null }
  if (response.error) throw response.error
  return response.data
}

interface PushResult {
  id: string
  status: string
  rev: number | null
  current: Record<string, unknown> | null
}

export const push = (
  client: SupabaseClient,
  ...changes: { tbl?: string; base?: number | null; data: object }[]
) =>
  call<PushResult[]>(client, 'push_changes', {
    changes: changes.map((c) => ({ tbl: 'books', base: null, ...c })),
  })

export const pull = (client: SupabaseClient, since = 0, max_rows = 500) =>
  call<{ tbl: string; rev: number; data: Record<string, unknown> }[]>(client, 'pull_changes', {
    since,
    max_rows,
  })
